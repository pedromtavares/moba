defmodule Moba.Admin.Onboarding.Cohort do
  @moduledoc false
  import Ecto.Query

  alias Moba.{Game, Onboarding, Repo}
  alias Moba.Engine.Schema.Battle
  alias Moba.Game.Training.Snapshot
  alias Moba.Onboarding.Event

  # A visit can begin at /start without a cover view. Always anchor the
  # observation window to the first view, including on return visits.
  def visits(since, now, mature_only) do
    starts =
      from e in Event,
        where: e.event in ["landing_viewed", "draft_viewed"] and e.inserted_at >= ^since,
        select: e.visit_id

    from(e in Event,
      where: e.visit_id in subquery(starts) and e.inserted_at <= ^now,
      order_by: e.inserted_at,
      select: {e.visit_id, e.event, e.inserted_at}
    )
    |> Repo.all()
    |> Enum.group_by(&elem(&1, 0))
    |> Enum.flat_map(fn {_, events} ->
      start = elem(hd(events), 2)
      stop = NaiveDateTime.add(start, 1, :day)

      if before?(start, since) || (mature_only && before?(now, stop)) do
        []
      else
        [for({_, name, at} <- events, before?(at, stop), into: %{}, do: {name, at})]
      end
    end)
  end

  def teams(since, now, mature_only) do
    until = if mature_only, do: NaiveDateTime.add(now, -1, :day), else: now

    teams =
      from([t, p] in Onboarding.first_guest_teams(),
        left_join: u in assoc(p, :user),
        where: t.inserted_at >= ^since and t.inserted_at <= ^until,
        select: %{id: t.id, start: t.inserted_at, registration: u.inserted_at}
      )
      |> Repo.all()

    ids = Enum.map(teams, & &1.id)
    events = events(ids)
    battles = battles(ids, now)
    legacy = legacy_rewards(battles, events)

    Enum.map(teams, fn team ->
      row(team, Map.get(events, team.id, []), Map.get(battles, team.id, []), legacy, now)
    end)
  end

  defp events(ids) do
    from(e in Event,
      left_join: draft in Event,
      on: e.visit_id == draft.visit_id and draft.event == "draft_viewed",
      where: e.training_team_id in ^ids,
      order_by: [e.inserted_at, e.id],
      select: %{e | device: coalesce(e.device, draft.device)}
    )
    |> Repo.all()
    |> Enum.group_by(& &1.training_team_id)
  end

  # Count the opening 3v3 by its match outcome. Only the first pairing
  # belongs in the turn-three funnel. Use the last saved turn for timing
  # because a later skill upgrade can rewrite a finished match.
  defp battles(ids, now) do
    from(b in Battle,
      join: e in assoc(b, :training_encounter),
      join: t in assoc(b, :training_team),
      left_join: a in assoc(b, :turns),
      left_join: m in assoc(b, :match),
      where: b.training_team_id in ^ids,
      where: e.turn == 1 or (is_nil(b.match_id) and (e.turn == 2 or b.winner_player_id == t.player_id)),
      group_by: [e.id, t.id, m.id],
      having: min(b.inserted_at) <= ^now and min(b.inserted_at) < datetime_add(t.inserted_at, 1, "day"),
      order_by: e.turn,
      select: %{
        id: min(b.id),
        team: t.id,
        number: e.turn,
        start: min(b.inserted_at),
        opening_match: not is_nil(m.id),
        finished: coalesce(m.phase == "finished", fragment("bool_and(?)", b.finished)),
        opening_finished: filter(count(b.id), b.training_index == 1 and b.finished) > 0,
        won:
          filter(count(b.id), (is_nil(m.id) and b.winner_player_id == t.player_id) or m.winner_id == t.player_id) > 0,
        first: min(a.inserted_at),
        attack: filter(min(a.inserted_at), fragment("?->>'player_id' = '-1'", a.attacker)),
        reply:
          filter(
            min(a.inserted_at),
            b.training_index == 1 and a.number == 2 and fragment("?->>'player_id' = '-2'", a.attacker)
          ),
        third: filter(min(a.inserted_at), b.training_index == 1 and a.number == 3),
        hero_two: filter(min(a.inserted_at), not is_nil(m.id) and fragment("?->>'hero_id' = '2'", a.attacker)),
        hero_three: filter(min(a.inserted_at), not is_nil(m.id) and fragment("?->>'hero_id' = '3'", a.attacker)),
        fifth_duel: filter(min(b.inserted_at), b.training_index == 5),
        last: max(a.inserted_at)
      }
    )
    |> Repo.all()
    |> Enum.group_by(& &1.team)
  end

  # Older games have no level event. Read only the first win per legacy
  # roster, never a live team's potentially much larger state or later levels.
  defp legacy_rewards(battles, events) do
    ids =
      for {id, games} <- battles,
          !Enum.any?(Map.get(events, id, []), &(&1.event == "team_created")),
          win = Enum.find(games, & &1.won),
          do: win.id

    from(b in Battle, where: b.id in ^ids, select: {b.id, b.training_state})
    |> Repo.all()
    |> Map.new(fn {id, state} -> {id, first_win_level?(state)} end)
  end

  defp first_win_level?(state) do
    with {:ok, %{reward: base, reward_mode: mode} = encounter} when is_integer(base) and mode in [:shared, :focus] <-
           Snapshot.read(state) do
      xp = get_in(encounter, [:reward_totals, :xp]) || base
      xp >= Game.xp_to_next_hero_level(2) * if(mode == :shared, do: 3, else: 1)
    else
      _ -> :unknown
    end
  end

  defp row(team, events, games, legacy, now) do
    stop = NaiveDateTime.add(team.start, 1, :day)
    inside = fn at -> is_struct(at, NaiveDateTime) && before?(at, stop) && !before?(now, at) end
    events = Enum.filter(events, &inside.(&1.inserted_at))
    created = Enum.find(events, &(&1.event == "team_created"))
    pick = Enum.find(events, &(&1.event == "battle_started"))
    first = Enum.find(games, &(&1.number == 1))
    second = Enum.find(games, &(&1.number == 2))
    wins = Enum.filter(games, &(&1.won && inside.(&1.last)))
    first_win = List.first(wins)
    level = Enum.find(events, &(&1.event == "level_up"))
    finished = first && first.finished && first.last
    reply = first && first.attack && first.reply

    marks =
      Enum.reduce(events, %{}, fn event, acc ->
        acc = Map.put_new(acc, event.event, event.inserted_at)

        if event.turn == 3 &&
             event.event in [
               "player_turn_ready",
               "attack_clicked",
               "attack_blocked_during_animation",
               "battle_page_exit",
               "battle_connection_lost",
               "battle_disconnected"
             ],
           do: Map.put(acc, event.event <> "_3", event.inserted_at),
           else: acc
      end)

    marks =
      Map.merge(marks, %{
        "team" => team.start,
        "start" => first && first.start,
        "turn" => first && first.first,
        "attack" => first && first.attack,
        "reply" => reply && (!first.opening_finished || first.third) && reply,
        "third" => first && first.third,
        "opening_match" => first && first.opening_match && first.start,
        "hero_two" => first && first.hero_two,
        "hero_three" => first && first.hero_three,
        "fifth_duel" => first && first.fifth_duel,
        "finish" => finished,
        "win" => finished && first.won && finished,
        "first_win" => first_win && first_win.last,
        "level_on_win" => first_win && level && level.turn == first_win.number && level.inserted_at,
        "second" => second && second.start,
        "second_finish" => second && second.finished && second.last,
        "level_up" => marks["level_up"] || legacy_level(wins, legacy),
        "registered" => team.registration && !before?(team.registration, team.start) && team.registration
      })
      |> Map.filter(fn {_, at} -> inside.(at) end)

    %{
      marks: marks,
      mature: !before?(now, stop),
      tracked: !is_nil(created),
      device: Enum.find_value(events, & &1.device) || "Unknown",
      release: (created && created.release) || "Before tracking",
      opening: if(first, do: if(first.opening_match, do: "Opening 3v3", else: "1v1 target")),
      hero: pick && pick.hero,
      build: pick && pick.build,
      mode:
        cond do
          marks["auto_battle_enabled"] && marks["attack_clicked"] -> "Manual + auto"
          marks["auto_battle_enabled"] -> "Auto only"
          marks["attack_clicked"] -> "Manual only"
          true -> "Unknown"
        end,
      outcome:
        cond do
          marks["win"] -> "Won"
          marks["finish"] -> "Lost or drew"
          marks["start"] -> "Unfinished"
          true -> "No battle"
        end
    }
  end

  defp legacy_level([first | rest], legacy) do
    case Map.get(legacy, first.id) do
      true -> first.last
      false -> if rest != [], do: hd(rest).last
      _ -> nil
    end
  end

  defp legacy_level([], _), do: nil

  defp before?(left, right), do: NaiveDateTime.before?(left, right)
end
