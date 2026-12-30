defmodule Moba.Onboarding do
  @moduledoc "First guest roster analytics. Browser observations never grant or confirm game progress."
  import Ecto.Query
  require Logger

  alias Moba.Game.Schema.TrainingTeam
  alias Moba.Onboarding.Event
  alias Moba.Repo

  @draft_events ~w(landing_viewed play_clicked draft_viewed hero_picked_1 hero_picked_2 hero_picked_3)
  @team_events ~w(training_viewed battle_screen_ready battle_result_visible continue_training_clicked training_returned first_victory_visible upgrade_skills_clicked)
  @turn_events ~w(player_turn_ready attack_clicked attack_blocked_during_animation auto_battle_enabled
                  battle_page_exit battle_connection_lost battle_disconnected)

  def observe(
        %{user: nil, player_id: nil, visit_id: visit},
        %{"event" => event, "device" => device}
      )
      when is_binary(visit) and event in @draft_events and device in ["mobile", "desktop"] do
    record(%{visit_id: visit, event: event, device: device})
  end

  def observe(
        %{player_id: player_id} = scope,
        %{"event" => event, "team" => id, "device" => device, "turn" => turn}
      )
      when is_integer(player_id) and is_integer(id) and id > 0 and id <= 9_223_372_036_854_775_807 and
             device in ["mobile", "desktop"] and
             ((event in @team_events and turn === 0) or (event in @turn_events and is_integer(turn) and turn in 1..100)) do
    if owner?(scope, id) do
      record(%{training_team_id: id, event: event, device: device, turn: turn})
    end
  end

  def observe(_, _), do: :ignore

  # The team's original owner stays nil when a guest registers. Look for
  # earlier starts before applying a date filter so a restart never counts twice.
  def first_guest_teams do
    started =
      from t in TrainingTeam,
        where: t.phase in ["playing", "engagement", "finished"] or (t.phase == "abandoned" and t.turn > 1)

    earlier =
      from t in started,
        where: t.player_id == parent_as(:first_team).player_id and t.id < parent_as(:first_team).id

    from t in started,
      as: :first_team,
      join: p in assoc(t, :player),
      where: is_nil(t.user_id) and is_nil(p.bot_options) and not exists(subquery(earlier))
  end

  defp owner?(scope, id) do
    cutoff = NaiveDateTime.add(NaiveDateTime.utc_now(), -1, :day)

    query =
      from t in first_guest_teams(), where: t.id == ^id and t.player_id == ^scope.player_id and t.inserted_at > ^cutoff

    case scope.user do
      nil -> Repo.exists?(where(query, [_, p], is_nil(p.user_id)))
      user -> Repo.exists?(where(query, [_, p], p.user_id == ^user.id))
    end
  end

  # Called with the owner-checked, locked states. A failed game transaction
  # produces no milestones and a telemetry outage cannot undo a battle.
  def track(scope, %{user_id: nil} = team, before, %{first_team: true} = run) do
    if NaiveDateTime.diff(NaiveDateTime.utc_now(), team.inserted_at) < 86_400 do
      milestones(scope, before, run)
      |> Enum.each(fn event ->
        attrs = Map.put(event, :training_team_id, team.id)
        Repo.after_commit(fn -> record(attrs) end)
      end)
    end
  end

  def track(_, _, _, _), do: :ok

  defp milestones(scope, %{phase: :draft}, %{phase: phase} = run) when phase in [:playing, :engagement] do
    release = String.slice(System.get_env("RENDER_GIT_COMMIT") || "local", 0, 8)
    created = %{event: "team_created", visit_id: scope[:visit_id], release: release}
    [created | opening_battle(run)]
  end

  defp milestones(_, %{phase: :playing, turn: 1}, %{phase: :engagement} = run), do: opening_battle(run)

  defp milestones(_, %{phase: :engagement} = before, %{phase: :playing} = run) do
    if Enum.all?(before.heroes, fn {_, unit} -> unit.hero.level == 1 end) &&
         Enum.any?(run.heroes, fn {_, unit} -> unit.hero.level >= 2 end),
       do: [%{event: "level_up", turn: before.turn}],
       else: []
  end

  defp milestones(_, %{phase: :playing} = before, %{phase: :playing} = run) do
    if Enum.any?(run.heroes, fn {id, unit} ->
         unit.hero.skill_levels_available < before.heroes[id].hero.skill_levels_available
       end),
       do: [%{event: "skill_spent"}],
       else: []
  end

  defp milestones(_, _, _), do: []

  defp opening_battle(%{encounters: [%{kind: kind} = e]} = run) when kind in [:farm, :opening_match] do
    pick = Enum.at(run[:picks] || [], e.recipient - 1)
    [%{event: "battle_started", hero: run.heroes[e.recipient].hero.avatar.name, build: pick[:preset_name] || "Custom"}]
  end

  defp opening_battle(_), do: []

  defp record(attrs) do
    attrs = Map.put(attrs, :inserted_at, NaiveDateTime.utc_now())
    Repo.insert_all(Event, [attrs], on_conflict: :nothing, timeout: 2_000, log: false)
    :ok
  rescue
    error in [Postgrex.Error, DBConnection.ConnectionError] ->
      Logger.warning("Onboarding event could not be saved (#{inspect(error.__struct__)}).")
      :ignore
  end
end
