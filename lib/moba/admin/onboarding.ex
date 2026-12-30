defmodule Moba.Admin.Onboarding do
  @moduledoc "First-day conversion for anonymous drafts and first guest teams."
  alias Moba.Admin.Onboarding.Cohort

  @funnel [
    {"team", "Team created", nil},
    {"start", "Started battle 1", "team"},
    {"attack", "First player turn", "start"},
    {"finish", "Finished battle 1", "start"},
    {"second", "Started battle 2", "finish"},
    {"second_finish", "Finished battle 2", "second"}
  ]

  @visits [
    {"landing_viewed", "Landing viewed", nil},
    {"play_clicked", "Play free clicked", "landing_viewed"},
    {"draft_viewed", "Draft opened", nil},
    {"hero_picked_1", "Picked first hero", "draft_viewed"},
    {"hero_picked_2", "Picked second hero", "hero_picked_1"},
    {"hero_picked_3", "Picked third hero", "hero_picked_2"},
    {"team_created", "Team saved", "draft_viewed"}
  ]

  @observations [
    {"training_viewed", "Camp before battle 1", "team"},
    {"battle_screen_ready", "Battle visible", "start"},
    {"attack_clicked", "Attack clicked", "start"},
    {"auto_battle_enabled", "Auto enabled", "start"},
    {"attack_blocked_during_animation", "Tapped during playback", "start"},
    {"battle_page_exit", "Page exit or reload", "start"},
    {"battle_connection_lost", "Connection lost", "start"},
    {"battle_disconnected", "Unclassified disconnect (legacy)", "start"},
    {"battle_result_visible", "Result visible", "finish"},
    {"continue_training_clicked", "Continue or upgrade clicked", "finish"},
    {"training_returned", "Camp after battle 1", "finish"}
  ]

  @reply [
    {"reply", "Still fighting after reply", "start"},
    {"player_turn_ready_3", "Next attack visible", "reply"},
    {"attack_clicked_3", "Next attack clicked", "player_turn_ready_3"},
    {"third", "Third turn saved", "reply"}
  ]

  @breakdowns [
    {:release, "Release"},
    {:opening, "First battle format"},
    {:device, "Screen size"},
    {:mode, "Battle controls"},
    {:outcome, "First result"},
    {:hero, "Opening hero"},
    {:build, "Opening build"}
  ]

  def report(scope, params, now \\ NaiveDateTime.utc_now())

  def report(%{user: %{is_admin: true}}, params, now) do
    period = if params["period"] in ["today", "7", "30"], do: params["period"], else: "7"
    mature_only = period != "today" && params["window"] == "complete"

    since =
      case period do
        "today" -> NaiveDateTime.new!(NaiveDateTime.to_date(now), ~T[00:00:00])
        days -> NaiveDateTime.add(now, -String.to_integer(days), :day)
      end

    teams = Cohort.teams(since, now, mature_only)
    visits = Cohort.visits(since, now, mature_only)
    all = Enum.map(teams, & &1.marks)
    complete = for t <- teams, t.mature, do: t.marks
    tracked = for t <- teams, t.tracked, do: t.marks

    %{
      period: period,
      mature_only: mature_only,
      since: since,
      now: now,
      total: length(all),
      open: length(all) - length(complete),
      tracked: length(tracked),
      inferred: Enum.count(teams, &(!&1.tracked && &1.marks["level_up"])),
      visits: length(visits),
      stopped: Enum.count(complete, &(&1["reply"] && !&1["third"])),
      unfinished: Enum.count(complete, &(&1["start"] && !&1["finish"])),
      funnel: metrics(all, @funnel),
      opening_match:
        metrics(all, [
          {"attack", "First hero acted", "opening_match"},
          {"hero_two", "Second hero acted", "opening_match"},
          {"hero_three", "Third hero acted", "opening_match"},
          {"fifth_duel", "Reached duel 5", "opening_match"},
          {"finish", "Finished 3v3", "opening_match"},
          {"second", "Started training fight", "opening_match"}
        ]),
      progress: [
        metric(all, {"win", "Won battle 1", "finish"}),
        metric(all, {"level_up", "Reached level 2+", "team"}),
        metric(tracked, {"level_on_win", "Leveled on first win", "first_win"}),
        metric(tracked, {"first_victory_visible", "First victory visible", "first_win"}),
        metric(tracked, {"upgrade_skills_clicked", "Upgrade skills clicked", "first_victory_visible"}),
        metric(tracked, {"skill_spent", "Spent a skill point", "level_up"}),
        metric(all, {"registered", "Registered", "team"})
      ],
      reply: metrics(tracked, @reply),
      observations: metrics(tracked, @observations),
      draft: metrics(visits, @visits),
      stops:
        complete
        |> Enum.reject(& &1["second"])
        |> Enum.frequencies_by(&last_step/1)
        |> Enum.sort_by(&elem(&1, 1), :desc),
      breakdowns: for({key, title} <- @breakdowns, do: {key, title, breakdown(teams, key)})
    }
  end

  def report(_, _, _), do: {:error, :unauthorized}

  defp metrics(rows, steps), do: Enum.map(steps, &metric(rows, &1))

  defp metric(rows, {key, label, base}) do
    eligible = if base, do: Enum.filter(rows, & &1[base]), else: rows
    reached = Enum.filter(eligible, & &1[key])

    seconds =
      if base && key not in ["win", "level_on_win"] do
        reached
        |> Enum.map(&NaiveDateTime.diff(&1[key], &1[base], :millisecond))
        |> Enum.reject(&(&1 < 0))
        |> Enum.sort()
        |> median()
      end

    %{key: key, label: label, count: length(reached), base: length(eligible), seconds: seconds}
  end

  defp median([]), do: nil

  defp median(values) do
    n = length(values)
    (Enum.at(values, div(n, 2)) + Enum.at(values, div(n - 1, 2))) / 2000
  end

  defp last_step(m) do
    cond do
      m["skill_spent"] -> "Spent a skill point"
      m["training_returned"] -> "Returned to training"
      m["continue_training_clicked"] -> "Clicked continue or upgrade"
      m["battle_result_visible"] -> "Saw the result"
      m["finish"] -> "Finished battle 1"
      m["fifth_duel"] -> "Reached duel 5"
      m["hero_three"] -> "Third hero entered combat"
      m["hero_two"] -> "Second hero entered combat"
      m["third"] -> "Three or more turns"
      m["reply"] && m["attack_clicked_3"] -> "Clicked next attack without a saved turn"
      m["reply"] && m["attack_blocked_during_animation_3"] -> "Tapped during the reply without a later click"
      m["reply"] && m["battle_connection_lost_3"] -> "Connection lost after the reply"
      m["reply"] && m["battle_page_exit_3"] -> "Page exit or reload after the reply"
      m["reply"] && m["player_turn_ready_3"] -> "Next attack visible without a click"
      m["reply"] && m["battle_disconnected_3"] -> "Unclassified disconnect after the reply (legacy)"
      m["reply"] && m["team_created"] -> "Replied, no next attack view recorded"
      m["reply"] -> "Opponent replied before tracking began"
      m["turn"] -> "Other unfinished exchange"
      m["start"] -> "Started without a turn"
      m["training_viewed"] -> "Reached training"
      true -> "Created team"
    end
  end

  defp breakdown(teams, key) do
    teams
    |> Enum.filter(&(key not in [:opening, :mode, :hero, :build] || &1.marks["start"]))
    |> Enum.group_by(&(&1[key] || "Unknown"))
    |> Enum.map(fn {name, group} ->
      %{
        name: name,
        total: length(group),
        finished: Enum.count(group, & &1.marks["finish"]),
        won: Enum.count(group, & &1.marks["win"]),
        level: Enum.count(group, & &1.marks["level_up"]),
        second: Enum.count(group, & &1.marks["second"])
      }
    end)
    |> Enum.sort_by(&{-&1.total, &1.name})
  end
end
