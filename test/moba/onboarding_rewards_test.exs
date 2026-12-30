defmodule Moba.OnboardingRewardsTest do
  use Moba.DataCase, async: true
  import Test.TeamHelper
  alias Moba.Game.TeamTraining
  alias Moba.Game.Training.Combat

  setup do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    %{scope: scope, run: team_state(scope, player)}
  end

  test "the winner stays in with remaining health and energy and a sweep levels the reserves too", ctx do
    run = ctx |> opening_run() |> simple_league()
    e = TeamTraining.active_encounter(run)
    [first, second | _] = e.dire
    duel = Combat.new_duel(%{e.units[1] | energy: 3}, simple_unit(first, 100, 20))
    e = %{e | duel: duel, battles: [duel.battle]}
    won = finish_team(%{run | encounters: [e], resolution: %{duel: duel}}, ctx.scope)
    [opening, next, _] = battles = hd(won.encounters).battles
    assert Enum.map(battles, & &1.attacker_id) == [1, 1, 1]
    assert next.defender_id == second.id
    survivor = List.last(opening.turns).attacker
    assert survivor.current_hp < survivor.total_hp
    assert survivor.current_mp < survivor.total_mp
    assert hd(next.turns).attacker.starting_hp == survivor.current_hp
    assert hd(next.turns).attacker.starting_mp == survivor.current_mp
    assert %{league_tier: 0, league_successes: 0, league_attempts: 0} = won
    assert TeamTraining.roster_alive?(won)
    assert Enum.all?(TeamTraining.team(won), &(&1.hero.level == 2 && &1.hero.skill_levels_available == 1))
  end

  test "opening rivals have increasing health, level-one skills and no starter items", ctx do
    run = opening_run(ctx)
    e = TeamTraining.active_encounter(run)
    assert e.kind == :opening_match
    assert Enum.uniq_by(e.dire ++ e.radiant, & &1.hero.avatar.code) |> length() == 6

    for unit <- e.radiant do
      assert unit.hero.items != []
      assert unit.hp == Game.Training.Loadouts.max_hp(unit)
      assert unit.energy == Game.Training.Loadouts.max_energy(unit)
    end

    opening = Combat.next_turn(e.duel)
    assert opening.attacker.total_hp == hd(e.radiant).hp
    assert opening.attacker.total_mp == hd(e.radiant).energy

    assert Enum.map(e.dire, & &1.hp) == [105, 135, 185]
    assert opening.defender.total_hp == 105

    for %{hero: hero} = unit <- e.dire do
      assert hero.level == 1
      assert hero.total_hp == unit.hp
      assert hero.total_hp < hero.avatar.total_hp
      assert hero.atk == hero.avatar.atk
      assert hero.armor == hero.avatar.armor
      assert hero.items == []
      assert hero.item_order == []
      assert hero.inventory_order == []
      assert unit.inventory == []
      assert unit.final_build == []
      refute unit.auto_buy
      assert length(hero.skills) == 4
      assert Enum.all?(hero.skills, &(&1.level == 1))
      assert Enum.reject(hero.skills, & &1.ultimate) == run.catalog.builds[hero.avatar_id].skills
      assert Enum.filter(hero.skills, & &1.ultimate) == [hero.avatar.ultimate]
      assert hero.skill_order == Game.Skills.default_skill_order(hero.skills)
    end
  end

  test "losing the opening 3v3 refunds one turn, restores the team and keeps the first-win reward", ctx do
    run = opening_run(ctx)
    e = TeamTraining.active_encounter(run)
    # Force each hero to fall to the opponent's first hit.
    units = Enum.reduce(run.order, e.units, fn id, units -> Map.update!(units, id, &simple_unit(&1, 1, 1)) end)
    duel = Combat.new_duel(units[1], hd(e.dire))
    e = %{e | units: units, duel: duel, battles: [duel.battle]}
    lost = finish_team(%{run | encounters: [e], resolution: %{duel: duel}}, ctx.scope)
    assert %{phase: :playing, turn: 2, league_attempts: 0} = lost
    assert lost.turns_left == Moba.turns_per_tier()
    assert lost.last_result.winner == :dire
    assert lost.last_result.rewards == []
    assert TeamTraining.roster_alive?(lost)
    assert Enum.map(hd(lost.encounters).battles, & &1.attacker_id) == run.order
    assert Enum.uniq(Enum.map(hd(lost.encounters).battles, & &1.defender_id)) == [hd(e.dire).id]
    assert TeamTraining.opening_reward_pending?(lost)
    first = win(lost, ctx.scope)
    assert hd(first.encounters).reward_totals == %{gold: 1500, xp: 1800}
    assert TeamTraining.target_xp(first, 1500) == 1500
    assert TeamTraining.restart(ctx.scope, first).phase == :playing
  end

  test "only the first shared Easy win tops up XP, including after a loss", %{scope: scope, run: run} do
    [target | rest] = run.targets[1]
    enemy = simple_unit(target.opponent, 5000, 10_000)
    run = put_in(run.targets[1], [%{target | opponent: enemy, defender: enemy.hero} | rest])
    run = put_in(run.heroes[1], simple_unit(run.heroes[1], 10, 1))
    lost = run |> TeamTraining.battle(target.id) |> finish_team(scope)
    assert lost.last_result.winner == :dire
    assert lost.last_result.rewards == []
    refute hd(lost.encounters)[:first_victory]

    assert TeamTraining.target_xp(lost, 1500) == 1800
    first = win(lost, scope)
    assert hd(first.encounters).reward_totals == %{gold: 1500, xp: 1800}

    assert Enum.all?(TeamTraining.team(first), fn h ->
             h.hero.level == 2 && h.hero.experience == 0 && h.hero.skill_levels_available == 1 &&
               h.hero.total_gold_farm == 500 && h.hero.total_xp_farm == 600
           end)

    assert Enum.map(hd(first.encounters).first_victory, & &1.id) == [1, 2, 3]

    assert TeamTraining.target_xp(first, 1500) == 1500
    second = win(first, scope)
    refute hd(second.encounters)[:first_victory]
    assert hd(second.encounters).reward_totals == %{gold: 1500, xp: 1500}
    assert Enum.all?(TeamTraining.team(second), &(&1.hero.total_xp_farm == 1100))
    assert TeamTraining.target_xp(TeamTraining.restart(scope, first), 1500) == 1500
  end

  test "Focus, Medium, higher tiers and later rosters keep their usual allocation", %{scope: scope, run: run} do
    focused = run |> TeamTraining.reward_mode(:focus) |> win(scope)
    assert [%{id: 1, level: 3, from_level: 1, xp: 1500, points: 1}] = hd(focused.encounters).first_victory
    assert focused.heroes[2].hero.level == 1
    assert focused.heroes[3].hero.total_xp_farm == 0
    assert hd(focused.encounters).reward_totals == %{gold: 1500, xp: 1500}

    medium = win(run, scope, 2)
    assert hd(medium.encounters).reward_totals == %{gold: 1800, xp: 1800}
    assert Enum.all?(hd(medium.encounters).first_victory, &(&1.xp == 600 && &1.level == 2))

    for later <- [%{run | first_team: false}, %{run | pve_tier: 1}] do
      normal = win(later, scope)
      assert hd(normal.encounters).reward_totals == %{gold: 1500, xp: 1500}
      refute hd(normal.encounters)[:first_victory]
    end
  end

  defp opening_run(ctx) do
    player = Game.get_player!(ctx.scope.player_id)
    draft = TeamTraining.draft(ctx.scope, player, ctx.run.catalog)
    {:ok, run} = TeamTraining.prepare_run(ctx.scope, draft, team_picks(ctx.scope), nil)
    run
  end

  defp win(run, scope, index \\ 0) do
    run = easy_target(run, 1, index)
    run |> TeamTraining.battle(Enum.at(run.targets[1], index).id) |> finish_team(scope)
  end
end
