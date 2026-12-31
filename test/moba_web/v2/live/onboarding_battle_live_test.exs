defmodule MobaWeb.V2.OnboardingBattleLiveTest do
  use MobaWeb.ConnCase, async: true
  import Phoenix.LiveViewTest
  import Test.TeamHelper
  alias Moba.Game.{TeamRuns, TeamTraining, TrainingEncounters}
  alias Moba.{Onboarding.Event, Repo}

  setup %{conn: conn} do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    %{conn: log_in_player(conn, player_id: player.id), scope: scope, team: team_run(scope, player)}
  end

  test "the cue appears on return of manual control, never during the enemy or automatic turns", %{
    conn: conn,
    scope: scope,
    team: team
  } do
    {:ok, team} =
      TeamRuns.update(scope, team, fn run ->
        [target | rest] = run.targets[1]
        opponent = simple_unit(target.opponent, 5000, 1)
        run = put_in(run.heroes[1], simple_unit(run.heroes[1], 5000, 50))
        run = put_in(run.targets[1], [%{target | opponent: opponent, defender: opponent.hero} | rest])
        TeamTraining.battle(run, target.id)
      end)

    [encounter] = TeamRuns.encounters(scope, team.id)
    {:ok, view, _} = live(conn, TrainingEncounters.path(encounter, 1))

    assert has_element?(
             view,
             "[phx-hook=OnboardingBattle][data-onboarding-team='#{team.id}'][data-onboarding-turn='1']"
           )

    assert has_element?(view, "#training-your-turn")
    attack(view)
    assert has_element?(view, "#attack-button[disabled]")
    refute has_element?(view, "#training-your-turn")
    play_reply(view)

    assert has_element?(
             view,
             "[data-onboarding-turn='3'] #attack-button:not([disabled]) #training-your-turn",
             "Your turn"
           )

    view |> element("#training-auto-battle") |> render_click()
    refute has_element?(view, "#training-your-turn")
    assert has_element?(view, "[data-onboarding-auto=true] #attack-button[disabled]")
    view |> element("#training-auto-battle") |> render_click()
    assert has_element?(view, "#training-your-turn")
    attack(view)
    refute has_element?(view, "#training-your-turn")
  end

  test "reward preview, first win, return to a spendable skill and immutable replay agree", %{
    conn: conn,
    scope: scope,
    team: team
  } do
    {:ok, team} =
      TeamRuns.update(scope, team, fn run ->
        # Keep the player's real skills so the earned point is spendable.
        [target | rest] = run.targets[1]
        opponent = simple_unit(target.opponent, 10, 1)
        run = put_in(run.heroes[1].hero.atk, 10_000)
        put_in(run.targets[1], [%{target | opponent: opponent, defender: opponent.hero} | rest])
      end)

    target = hd(TeamRuns.state(team).targets[1])
    {:ok, training, _} = live(conn, ~p"/training")
    assert has_element?(training, "[data-onboarding-stage=training_viewed]")
    assert has_element?(training, "#target-rewards-#{target.id}", "+1800")
    assert has_element?(training, "#target-rewards-#{target.id}[title*='Each hero: +500 Gold and +600 XP']")
    training |> element("#gank-#{target.id}") |> render_click()
    [encounter] = TeamRuns.encounters(scope, team.id)
    path = TrainingEncounters.path(encounter, 1)
    {:ok, battle, _} = live(conn, path)
    attack(battle)
    assert has_element?(battle, "#training-battle-result[data-first-victory=true] .team-result-spoils", "+1800 XP")
    assert has_element?(battle, "#training-first-progress", "Each hero earned a skill point")

    for id <- 1..3 do
      assert has_element?(battle, "#training-level-up-#{id} b", "Lv 1 → 2")
      assert has_element?(battle, "#training-level-up-#{id} span", "+600 XP")
    end

    refute has_element?(battle, "#training-your-turn")

    return = "/training?run=#{team.id}&upgrade=1"
    assert has_element?(battle, "#training-continue[href='#{return}']", "Upgrade skills")
    {:ok, training, _} = live(conn, return)
    assert has_element?(training, "#team-training-page[phx-mounted][data-onboarding-stage=training_returned]")
    assert has_element?(training, "#team-hero-panel-1 .hud-upgrade")
    saved = TeamRuns.get!(scope, team.id)
    hero = TeamRuns.state(saved).heroes[1].hero
    choice = Enum.find(hero.skills, &Game.can_level_skill?(hero, &1))
    render_click(training, "skill", %{"code" => choice.code, "hero_id" => "1"})
    updated = TeamRuns.get!(scope, team.id)
    assert TeamRuns.state(updated).heroes[1].hero.skill_levels_available == 0
    assert Enum.sort(Enum.map(Repo.all(Event), & &1.event)) == ~w(battle_started level_up skill_spent team_created)

    {:ok, replay, _} = live(conn, path)
    assert has_element?(replay, "#training-level-up-1 b", "Lv 1 → 2")
    assert has_element?(replay, "#training-continue", "Continue training")
    assert TeamRuns.get!(scope, team.id).lock_version == updated.lock_version
  end

  defp attack(view) do
    view |> element("#combat-stage") |> render_hook("next-turn", %{"hero_id" => "1", "skill_id" => "", "item_id" => ""})
  end

  defp play_reply(view) do
    scene =
      view
      |> render()
      |> LazyHTML.from_fragment()
      |> LazyHTML.query("#combat-stage")
      |> LazyHTML.attribute("data-scene")
      |> hd()
      |> Jason.decode!()

    view
    |> element("#combat-stage")
    |> render_hook("training-playback-ready", %{"frame" => scene["trainingPlayback"]["frame"]})
  end
end
