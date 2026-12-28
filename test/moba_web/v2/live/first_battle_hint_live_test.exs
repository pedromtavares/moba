defmodule MobaWeb.V2.FirstBattleHintLiveTest do
  use MobaWeb.ConnCase, async: true
  import Phoenix.LiveViewTest
  import Test.TeamHelper

  test "a new guest roster guides players through one completed target battle with each hero", %{conn: conn} do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    record = team_run(scope, player)
    conn = log_in_player(conn, player_id: player.id)

    for id <- [1, 2, 3] do
      current = Game.TeamRuns.get!(scope, record.id)

      {:ok, current} =
        Game.TeamRuns.update(scope, current, fn run ->
          run |> easy_target(id) |> Game.TeamTraining.select(run.selected)
        end)

      run = Game.TeamRuns.state(current)
      {:ok, view, _} = live(conn, "/training")

      assert has_element?(view, "#team-select-#{run.selected}[aria-selected=true]")
      assert has_element?(view, "#team-select-#{id}[data-battle-guide]")
      refute has_element?(view, ".team-hero-selector button:not(#team-select-#{id})[data-battle-guide]")
      assert has_element?(view, "#first-battle-hero-arrow-#{id}[aria-hidden=true]")

      first = hd(run.targets[id])

      if id == 1 do
        assert has_element?(
                 view,
                 "#training-target-#{first.id}[data-difficulty=weak][data-opening-target] #gank-#{first.id}"
               )

        refute has_element?(view, "[data-opening-target]:not(#training-target-#{first.id})")
      else
        refute has_element?(view, "[data-opening-target]")
      end

      assert has_element?(view, "#team-hero-panel-#{id} #first-battle-arrow-#{first.id}[aria-hidden=true]")
      refute has_element?(view, ".first-battle-arrow:not(#first-battle-arrow-#{first.id})")

      view |> element("#gank-#{first.id}") |> render_click()
      pending = Game.TeamRuns.get!(scope, record.id)
      assert %{recipient: ^id, status: :pending} = Game.TeamTraining.active_encounter(Game.TeamRuns.state(pending))
      {:ok, _} = Game.TeamRuns.update(scope, pending, &finish_team(&1, scope))
    end

    {:ok, returned, _} = live(conn, "/training")
    assert has_element?(returned, ".targets .battle-button")
    refute has_element?(returned, ".first-battle-arrow, .first-battle-hero-arrow, [phx-hook=TutorialStep]")
  end

  test "a fresh roster on a registered Grandmaster account has no onboarding arrows", %{conn: conn} do
    {scope, player} = team_account(6)
    team_run(scope, player)
    conn = conn |> log_in_user(scope.user) |> put_session(:player_id, player.id)

    {:ok, view, _} = live(conn, "/training")
    assert has_element?(view, ".targets .battle-button")
    refute has_element?(view, "[data-opening-target]")
    refute has_element?(view, ".first-battle-arrow, .first-battle-hero-arrow, [data-battle-guide]")
  end

  test "a guest's first roster still points to unspent skill points before a challenge", %{conn: conn} do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    record = team_run(scope, player)

    {:ok, _} =
      Game.TeamRuns.update(scope, record, fn run ->
        run
        |> Map.put(:turns_left, 0)
        |> put_in([:heroes, 2, :hero, Access.key(:skill_levels_available)], 1)
      end)

    {:ok, view, _} = live(log_in_player(conn, player_id: player.id), "/training")
    assert has_element?(view, "#league-hero-skill-arrow[style='left: 50.0%']")
    assert has_element?(view, "#team-2-league-hud-skill-arrow")
  end

  test "old tutorial states cannot open guides or force the solo Shop open", %{conn: conn} do
    hero = create_base_hero(%{gold: 800})
    conn = log_in_player(conn, player_id: hero.player_id)

    for step <- [1, 3, 7, 8, 20, 30, 31] do
      Game.update_tutorial_step!(hero.player, step)
      {:ok, training, _} = live(conn, "/training")
      refute has_element?(training, "[phx-hook=TutorialStep], .first-battle-arrow")
      assert has_element?(training, "#shop-modal.d-none")
      assert has_element?(training, ".farm-tabs #farm-tab-meditation")

      for path <- ["/base", "/arena"] do
        {:ok, page, _} = live(conn, path)
        refute has_element?(page, "[phx-hook=TutorialStep], .first-battle-arrow")
      end

      assert Game.get_player!(hero.player_id).tutorial_step == step
      assert Game.list_matches(hero.player) == []
    end
  end

  test "opening an old roster repairs mirrors and duplicates without charging a turn or refresh", %{conn: conn} do
    {scope, player} = team_account(4)
    record = team_run(scope, player)

    {:ok, record} =
      Game.TeamRuns.update(scope, record, fn run ->
        [mirror | rest] = run.targets[1]
        [first, duplicate, last] = run.targets[2]
        mirror = %{mirror | defender: run.heroes[3].hero, opponent: run.heroes[3]}
        duplicate = %{duplicate | defender: first.defender, opponent: first.opponent}

        run
        |> Map.delete(:first_team)
        |> put_in([:targets, 1], [mirror | rest])
        |> put_in([:targets, 2], [first, duplicate, last])
      end)

    before = Game.TeamRuns.state(record)
    mirror_id = hd(before.targets[1]).id
    assert Game.TeamTraining.battle(before, mirror_id) == before

    conn = conn |> log_in_user(scope.user) |> put_session(:player_id, player.id)
    {:ok, view, _} = live(conn, "/training")
    saved = Game.TeamRuns.get!(scope, record.id) |> Game.TeamRuns.state()
    assert saved.turns_left == before.turns_left
    assert Game.TeamTraining.target_refreshes_left(saved) == Game.TeamTraining.target_refreshes_left(before)
    assert saved.targets[3] == before.targets[3]
    refute has_element?(view, "#gank-#{mirror_id}")

    roster = Enum.map(Game.TeamTraining.team(saved), & &1.hero.avatar.code)

    for id <- [1, 2] do
      codes = Enum.map(saved.targets[id], & &1.defender.avatar.code)
      assert length(Enum.uniq(codes)) == 3
      refute Enum.any?(codes, &(&1 in roster))
      for target <- saved.targets[id], do: assert(has_element?(view, "#gank-#{target.id}"))
    end
  end

  test "opening an existing roster fills missing targets and persists their battle IDs", %{conn: conn} do
    {scope, player} = team_account(0)
    record = team_run(scope, player)

    {:ok, record} =
      Game.TeamRuns.update(scope, record, fn run ->
        %{run | targets: Map.new(run.targets, fn {id, targets} -> {id, Enum.take(targets, 2)} end)}
      end)

    conn = conn |> log_in_user(scope.user) |> put_session(:player_id, player.id)
    {:ok, view, _} = live(conn, "/training")
    saved = record |> then(&Game.TeamRuns.get!(scope, &1.id)) |> Game.TeamRuns.state()

    for id <- saved.order do
      assert length(saved.targets[id]) == 3
      for target <- saved.targets[id], do: assert(has_element?(view, "#team-hero-panel-#{id} #gank-#{target.id}"))
    end
  end
end
