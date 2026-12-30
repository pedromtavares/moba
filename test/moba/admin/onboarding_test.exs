defmodule Moba.Admin.OnboardingTest do
  use Moba.DataCase, async: true
  import Test.TeamHelper
  alias Moba.Admin.Onboarding, as: Report
  alias Moba.Engine.Schema.Turn
  alias Moba.Game.{TeamRuns, TeamTraining}
  alias Moba.Game.Schema.TrainingTeam
  alias Moba.Onboarding.Event

  @admin %{user: %{is_admin: true}}

  setup do
    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    %{player: player, scope: scope, team: team_run(scope, player)}
  end

  test "a stopped exchange counts only after 24h and out-of-window activity cannot repair it", %{
    scope: scope,
    team: team
  } do
    exchange = play_until_reply(scope, team)
    day = NaiveDateTime.add(team.inserted_at, 1, :day)

    for {name, number} <- [{"attack_clicked", 1}, {"attack_blocked_during_animation", 3}, {"player_turn_ready", 3}] do
      Moba.Onboarding.observe(scope, %{"event" => name, "team" => team.id, "turn" => number, "device" => "mobile"})
    end

    fresh = Report.report(@admin, %{}, NaiveDateTime.add(day, -1))
    assert fresh.open == 1
    assert fresh.unfinished == 0
    assert fresh.stopped == 0
    assert Report.report(@admin, %{"window" => "complete"}, NaiveDateTime.add(day, -1)).total == 0
    assert metric(fresh.funnel, "attack").count == 1
    assert metric(fresh.reply, "player_turn_ready_3").count == 1
    assert metric(fresh.reply, "attack_clicked_3").count == 0
    assert metric(fresh.observations, "attack_blocked_during_animation").count == 1
    assert group(fresh, :device).name == "mobile"
    assert group(fresh, :mode).name == "Manual only"
    assert group(fresh, :hero).name == TeamRuns.state(team).heroes[1].hero.avatar.name

    {:ok, _} = TeamRuns.update(scope, exchange, &finish_team(&1, scope))
    [battle] = TeamRuns.encounters(scope, team.id) |> hd() |> Map.fetch!(:battle_ids)
    from(t in Turn, where: t.battle_id == ^battle and t.number >= 3) |> Repo.update_all(set: [inserted_at: day])
    from(e in Event, where: e.event == "level_up") |> Repo.update_all(set: [inserted_at: day])

    full = Report.report(@admin, %{"window" => "complete"}, NaiveDateTime.add(day, 3600))
    assert full.total == 1
    assert full.open == 0
    assert full.unfinished == 1
    assert full.stopped == 1
    assert full.stops == [{"Tapped during the reply without a later click", 1}]
    assert metric(full.funnel, "finish").count == 0
    assert metric(full.progress, "level_up").count == 0
    assert metric(full.reply, "third").count == 0
  end

  test "exits, connection losses and legacy events stay separate after the reply", %{scope: scope, team: team} do
    play_until_reply(scope, team)
    day = NaiveDateTime.add(team.inserted_at, 1, :day)

    for {event, label} <- [
          {"battle_disconnected", "Unclassified disconnect after the reply (legacy)"},
          {"battle_page_exit", "Page exit or reload after the reply"},
          {"battle_connection_lost", "Connection lost after the reply"}
        ] do
      Moba.Onboarding.observe(scope, %{"event" => event, "team" => team.id, "turn" => 3, "device" => "mobile"})
      report = Report.report(@admin, %{}, day)
      assert report.stops == [{label, 1}]
      assert metric(report.observations, event).count == 1
      Repo.delete!(Repo.get_by!(Event, event: event))
    end
  end

  test "draft, repeat, bot and account-owned teams are excluded, and a guest claim is retained", %{
    team: team,
    player: player
  } do
    new_player = Game.create_player!(%{})
    {:ok, _} = TeamRuns.draft(%{user: nil, player_id: new_player.id}, new_player)
    {account, registered} = team_account(0)
    team_run(account, registered)
    bot = Game.create_player!(%{})
    bot |> Ecto.Changeset.change() |> Ecto.Changeset.put_embed(:bot_options, %{tier: 1}) |> Repo.update!()
    team_run(%{user: nil, player_id: bot.id}, bot)

    # Ensure an earlier, abandoned first team wins even if it is out of range.
    another = Game.create_player!(%{})
    old = NaiveDateTime.add(team.inserted_at, -31, :day)
    Repo.insert!(%TrainingTeam{player_id: another.id, state: team.state, phase: "abandoned", turn: 2, inserted_at: old})
    team_run(%{user: nil, player_id: another.id}, another)

    user = create_user()
    player |> Ecto.Changeset.change(user_id: user.id) |> Repo.update!()
    report = Report.report(@admin, %{"period" => "30"})
    assert report.total == 1
    assert report.tracked == 1
    assert metric(report.progress, "registered").count == 1
    assert metric(report.funnel, "start").count == 0
  end

  test "older wins use their saved rewards and do not fabricate browser or skill events", %{scope: scope, team: team} do
    {:ok, older} = TeamRuns.update(scope, team, &Map.put(&1, :first_team, false))
    first = win(scope, older)
    Repo.delete_all(Event)
    before = Report.report(@admin, %{})
    assert before.total == 1
    assert before.tracked == 0
    assert before.inferred == 0
    assert metric(before.funnel, "finish").count == 1
    assert metric(before.progress, "level_up").count == 0
    assert metric(before.progress, "skill_spent").base == 0
    assert group(before, :release).name == "Before tracking"

    win(scope, first)
    after_second = Report.report(@admin, %{})
    assert after_second.inferred == 1
    assert metric(after_second.progress, "level_up").count == 1
    assert metric(after_second.funnel, "second_finish").count == 1
    assert Enum.all?(after_second.observations, &(&1.base == 0))
  end

  test "the first save survives retry and rolled-back changes publish no events", %{scope: scope, team: team} do
    assert {:error, :cancel} =
             Repo.transaction(fn ->
               win(scope, team)
               Repo.rollback(:cancel)
             end)

    assert [%{event: "team_created"}] = Repo.all(Event)
    won = win(scope, team)
    assert {:error, :stale} = TeamRuns.update(scope, team, & &1)
    win(scope, won)
    assert Enum.sort(Enum.map(Repo.all(Event), & &1.event)) == ~w(battle_started level_up team_created)
  end

  test "the first victory can be in battle two and is distinct from the first result", %{scope: scope, team: team} do
    {:ok, first} =
      TeamRuns.update(scope, team, fn run ->
        [target | rest] = run.targets[1]
        enemy = simple_unit(target.opponent, 5000, 10_000)
        run = put_in(run.targets[1], [%{target | opponent: enemy, defender: enemy.hero} | rest])
        run = put_in(run.heroes[1], simple_unit(run.heroes[1], 10, 1))
        TeamTraining.battle(run, target.id)
      end)

    {:ok, loss} = TeamRuns.update(scope, first, &finish_team(&1, scope))
    win(scope, loss)

    for event <- ["first_victory_visible", "upgrade_skills_clicked"] do
      Moba.Onboarding.observe(scope, %{"event" => event, "team" => team.id, "turn" => 0, "device" => "mobile"})
    end

    report = Report.report(@admin, %{})
    assert metric(report.progress, "win").count == 0
    assert metric(report.progress, "level_on_win").count == 1
    assert metric(report.progress, "first_victory_visible").count == 1
    assert metric(report.progress, "upgrade_skills_clicked").count == 1
    assert metric(report.observations, "battle_result_visible").count == 0
    assert metric(report.observations, "continue_training_clicked").count == 0
    assert metric(report.funnel, "second_finish").count == 1
    assert metric(report.progress, "skill_spent").count == 0
  end

  defp play_until_reply(scope, team) do
    {:ok, start} =
      TeamRuns.update(scope, team, fn run ->
        [target | rest] = run.targets[1]
        enemy = simple_unit(target.opponent, 5000, 1)
        run = put_in(run.heroes[1], simple_unit(run.heroes[1], 5000, 100))
        run = put_in(run.targets[1], [%{target | opponent: enemy, defender: enemy.hero} | rest])
        TeamTraining.battle(run, target.id)
      end)

    {:ok, exchange} =
      TeamRuns.update(scope, start, fn run ->
        run = TeamTraining.battle_action(scope, run, %{auto: true})
        TeamTraining.battle_action(scope, run, %{auto: true})
      end)

    exchange
  end

  defp win(scope, record) do
    {:ok, battle} =
      TeamRuns.update(scope, record, fn run ->
        run |> easy_target() |> TeamTraining.battle(hd(run.targets[1]).id)
      end)

    {:ok, result} = TeamRuns.update(scope, battle, &finish_team(&1, scope))
    result
  end

  defp metric(metrics, key), do: Enum.find(metrics, &(&1.key == key))

  defp group(report, key) do
    {^key, _, [group]} = List.keyfind(report.breakdowns, key, 0)
    group
  end
end
