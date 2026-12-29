defmodule Moba.OnboardingRewardsTest do
  use Moba.DataCase, async: true
  import Test.TeamHelper
  alias Moba.Game.TeamTraining

  setup do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    %{scope: scope, run: team_state(scope, player)}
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

  defp win(run, scope, index \\ 0) do
    run = easy_target(run, 1, index)
    run |> TeamTraining.battle(Enum.at(run.targets[1], index).id) |> finish_team(scope)
  end
end
