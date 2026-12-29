defmodule MobaWeb.V2.OpeningMatchLiveTest do
  use MobaWeb.ConnCase, async: true
  import Phoenix.LiveViewTest
  alias Moba.Game.Training.Combat
  alias Moba.Game.{TeamRuns, TeamTraining, TrainingEncounters}
  alias Moba.Admin.Onboarding

  setup %{conn: conn} do
    picks =
      for code <- ~w(juggernaut lina tusk) do
        avatar = Game.get_avatar_by_code!(code)
        {skills, _} = Game.skill_build_for(avatar.role, 0)
        %{"avatar" => to_string(avatar.id), "skills" => Enum.map(skills, &to_string(&1.id)), "preset" => 0}
      end

    draft = get(conn, ~p"/start")
    created = recycle(draft) |> post(~p"/start", team: "true", roster: Jason.encode!(picks))
    scope = %{user: nil, player_id: get_session(created, :player_id)}
    team = TeamRuns.active(scope, scope.player_id)
    [opening] = TeamRuns.encounters(scope, team.id)
    path = TrainingEncounters.path(opening)
    assert redirected_to(created) == path
    %{conn: recycle(created), scope: scope, team: team, path: path}
  end

  test "the opening 3v3 keeps the survivor fighting and grants one shared reward", ctx do
    %{conn: conn, scope: scope, team: team, path: path} = ctx
    set_opponents(ctx, 200, 5)
    {:ok, view, _} = live(conn, path)
    assert has_element?(view, "[data-opening-match='1'] #attack-button[data-hero='1']:not([disabled])")
    assert has_element?(view, "#active-skill-name", "Omnislash")
    assert has_element?(view, "#training-auto-match")
    refute has_element?(view, "#training-fight-battle")
    opening = scene(view)
    assert length(opening["lineups"]["left"]) == 3
    assert length(opening["lineups"]["right"]) == 3

    attack(view)
    refute has_element?(view, "#training-your-turn")
    advance(view)
    assert has_element?(view, "[data-onboarding-turn='3'] #training-your-turn", "Your turn")
    assert has_element?(view, "#active-skill-name", "Decay")
    assert has_element?(view, "#opening-skill-tip", "heal")
    assert step(report().reply, "reply") == 1
    assert step(report().reply, "third") == 0

    play_until(view, "#opening-handoff")
    assert has_element?(view, "#opening-handoff", "Juggernaut")
    refute has_element?(view, "#training-battle-result")
    advance(view)
    assert has_element?(view, "[data-opening-match='2'] #attack-button[data-hero='1']")
    assert scene(view)["openingMatch"]["copy"] == "Juggernaut stays in."
    assert Enum.map(scene(view)["lineups"]["left"], & &1["state"]) == ~w(current reserve reserve)
    assert Enum.map(scene(view)["lineups"]["right"], & &1["state"]) == ~w(fallen current reserve)
    next_turn = step_after_first_duel(scope, team)

    # A refresh resumes the pairing, including the same counters and loadouts.
    {:ok, camp, _} = live(conn, ~p"/training")
    assert has_element?(camp, "#team-resume[href='#{path}']")
    {:ok, view, _} = live(conn, path)
    assert has_element?(view, "[data-onboarding-turn='#{next_turn}'] #attack-button[data-hero='1']")
    play_until(view, "#opening-handoff")
    assert has_element?(view, "#opening-handoff", "Juggernaut")
    advance(view)
    assert has_element?(view, "[data-opening-match='3'] #attack-button[data-hero='1']")
    partial = report()
    assert step(partial.opening_match, "hero_two") == 0
    assert step(partial.opening_match, "hero_three") == 0
    assert step(partial.funnel, "finish") == 0
    assert step(partial.funnel, "second") == 0
    assert step(partial.progress, "win") == 0

    play_until(view, "#training-battle-result")
    assert has_element?(view, "#training-battle-result[data-first-victory=true]", "Victory")
    refute has_element?(view, "#training-battle-result[data-league]")
    refute has_element?(view, "#training-battle-result .league-outcome-eyebrow")
    assert has_element?(view, "#training-continue[href='/training?run=#{team.id}&upgrade=1']", "Upgrade Juggernaut")

    for id <- 1..3 do
      assert has_element?(view, "#training-level-up-#{id} b", "Lv 1 → 2")
    end

    saved = TeamRuns.get!(scope, team.id)
    run = TeamRuns.state(saved)
    assert %{turn: 2, turns_left: 4, league_attempts: 0, league_tier: 0} = run
    assert Enum.all?(TeamTraining.team(run), &(&1.hero.total_xp_farm == 600 && &1.hero.total_gold_farm == 500))
    assert TeamTraining.roster_alive?(run)
    assert [match] = TeamRuns.encounters(scope, team.id)
    assert match.winner == :radiant
    assert length(match.battle_ids) == 3
    assert Enum.all?(run.order, &(length(run.targets[&1]) == 3))
    full = report()
    assert step(full.funnel, "finish") == 1
    assert step(full.progress, "win") == 1
    assert step(full.progress, "level_on_win") == 1
    assert step(full.opening_match, "hero_three") == 0
    assert step(full.opening_match, "fifth_duel") == 0
    assert step(full.funnel, "second") == 0

    {:ok, replay, _} = live(conn, TrainingEncounters.path(match, 1))
    refute has_element?(replay, "#training-first-progress")
    {:ok, result, _} = live(conn, path)
    assert has_element?(result, "#training-first-progress")
    assert has_element?(result, "#training-battle-link-1")
    assert TeamRuns.get!(scope, team.id).lock_version == saved.lock_version

    {:ok, training, _} = live(conn, ~p"/training?#{[run: team.id, upgrade: 1]}")
    target = hd(run.targets[1])
    assert has_element?(training, "#team-hero-panel-1 [data-opening-target]")
    training |> element("#gank-#{target.id}") |> render_click()
    assert step(report().funnel, "second") == 1
  end

  test "auto all battles completes the 3v3 and stops before the next training fight", ctx do
    {:ok, view, _} = live(ctx.conn, ctx.path)
    [_, enemy] = scene(view)["units"]
    assert enemy["build"]["items"] == []
    assert length(enemy["build"]["skills"]) == 4
    view |> element("#training-auto-match") |> render_click()
    assert has_element?(view, "[data-onboarding-auto=true] #attack-button[disabled]")
    play_until(view, "#training-battle-result", true)
    assert has_element?(view, "#training-continue")
    assert [%{kind: :opening_match, status: :finished}] = TeamRuns.encounters(ctx.scope, ctx.team.id)
    [match] = TeamRuns.get!(ctx.scope, ctx.team.id) |> TeamRuns.state() |> Map.fetch!(:encounters)
    assert length(match.battles) in 3..5
    assert step(report().opening_match, "fifth_duel") == if(length(match.battles) == 5, do: 1, else: 0)
    assert Enum.all?(match.battles, &(&1.defender.items == [] && length(&1.defender.skills) == 4))

    for [previous, next] <- Enum.chunk_every(match.battles, 2, 1, :discard) do
      assert previous.winner_id in [next.attacker_id, next.defender_id]
    end
  end

  test "defeat continues to normal training with every hero ready and no forced rematch", ctx do
    set_opponents(ctx, 5000, 10_000)
    {:ok, view, _} = live(ctx.conn, ctx.path)
    play_until(view, "#training-battle-result")
    assert has_element?(view, "#training-battle-result[data-result=defeat] #training-result-title", "Defeat")
    refute has_element?(view, "#training-battle-result .league-outcome-copy p")
    refute has_element?(view, "#training-first-progress")
    assert has_element?(view, "#training-continue", "Continue training")
    assert step(report().funnel, "finish") == 1
    assert step(report().progress, "win") == 0
    assert step(report().opening_match, "hero_two") == 1
    assert step(report().opening_match, "hero_three") == 1
    {:ok, training, _} = view |> element("#training-continue") |> render_click() |> follow_redirect(ctx.conn)
    refute has_element?(training, "#team-resume")
    assert has_element?(training, "#team-hero-panel-1 [data-opening-target] .battle-button:enabled")
    training |> element("[data-opening-target] .battle-button") |> render_click()
    assert step(report().funnel, "second") == 1
  end

  defp report, do: Onboarding.report(%{user: %{is_admin: true}}, %{})
  defp step(metrics, key), do: Enum.find(metrics, &(&1.key == key)).count

  # Keep result and handoff checks deterministic. The auto test plays the actual random roster.
  defp set_opponents(ctx, hp, attack) do
    {:ok, _} =
      TeamRuns.update(ctx.scope, ctx.team, fn run ->
        e = TeamTraining.active_encounter(run)
        dire = Enum.map(e.dire, &Test.TeamHelper.simple_unit(&1, hp, attack))
        units = Map.new(e.radiant ++ dire, &{&1.id, &1})
        duel = Combat.new_duel(hd(e.radiant), hd(dire), type: e.duel.battle.type)
        e = %{e | dire: dire, units: units, duel: duel, battles: [duel.battle]}
        %{run | encounters: [e], resolution: %{duel: duel}}
      end)
  end

  defp step_after_first_duel(scope, team) do
    [match] = TeamRuns.get!(scope, team.id) |> TeamRuns.state() |> Map.fetch!(:encounters)
    length(hd(match.battles).turns) + 1
  end

  defp play_until(view, selector, auto \\ false) do
    Enum.reduce_while(1..100, nil, fn _, _ ->
      cond do
        has_element?(view, selector) -> {:halt, :done}
        !auto && has_element?(view, "#attack-button:enabled") -> {:cont, attack(view)}
        true -> {:cont, advance(view)}
      end
    end)

    assert has_element?(view, selector)
  end

  defp attack(view) do
    button = view |> element("#attack-button") |> render() |> LazyHTML.from_fragment() |> LazyHTML.query("button")
    [hero_id] = LazyHTML.attribute(button, "data-hero")
    skill_id = List.first(LazyHTML.attribute(button, "data-skill")) || ""
    view |> element("#combat-stage") |> render_hook("next-turn", %{"hero_id" => hero_id, "skill_id" => skill_id})
  end

  defp advance(view) do
    frame = scene(view)["trainingPlayback"]["frame"]
    view |> element("#combat-stage") |> render_hook("training-playback-ready", %{"frame" => frame})
  end

  defp scene(view) do
    view
    |> element("#combat-stage")
    |> render()
    |> LazyHTML.from_fragment()
    |> LazyHTML.query("#combat-stage")
    |> LazyHTML.attribute("data-scene")
    |> hd()
    |> Jason.decode!()
  end
end
