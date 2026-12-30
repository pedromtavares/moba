defmodule Moba.Game.TeamTraining do
  @moduledoc "Independent three-hero training with persistent per-hero targets and real combat."
  alias Moba.{Accounts, Game, Repo}
  alias Moba.Game.{Leagues, Targets}
  alias Moba.Game.Query.SkillQuery
  alias Moba.Game.Training.Loadouts
  alias Moba.Game.Training.Combat
  alias Moba.Game.Schema.Player
  alias Moba.Engine.Core.Turns
  @reward_multiplier 3
  @max_gold_farm 30_000

  def draft(scope, player, catalog) do
    %{
      phase: :draft,
      name: if(scope.user, do: scope.user.username),
      player_id: player.id,
      picks: [],
      heroes: %{},
      order: [1, 2, 3],
      selected: 1,
      reward_mode: :shared,
      pve_tier: player.pve_tier,
      goal: Moba.max_available_league(player.pve_tier),
      league_tier: 0,
      league_attempts: 0,
      league_successes: 0,
      turns_left: Moba.turns_per_tier(),
      reserve_turns: Moba.total_pve_turns(player.pve_tier),
      turn: 1,
      targets: %{},
      target_sequence: 0,
      target_refreshes_used: 0,
      encounters: [],
      catalog: catalog,
      unlocked_codes: if(scope.user, do: Accounts.unlocked_codes_for(scope.user), else: []),
      boss: nil,
      boss_attempts: 0,
      last_result: nil,
      started_at: NaiveDateTime.utc_now()
    }
  end

  def add_pick(_scope, %{phase: :draft} = run, %{"avatar" => avatar_id, "skills" => ids} = params) do
    player = Game.get_player!(run.player_id)

    with true <- length(run.picks) < 3,
         {:ok, avatar, skills} <- Game.Training.creation_loadout(player, avatar_id, ids),
         false <- Enum.any?(run.picks, &(&1.avatar.id == avatar.id)) do
      pick = %{avatar: avatar, skills: skills}
      pick = Map.put(pick, :preset_name, selected_preset(pick, params))
      {:ok, %{run | picks: run.picks ++ [pick]}}
    else
      _ -> {:error, "Choose a different unlocked avatar and three unlocked skills."}
    end
  end

  def add_pick(_, _, _), do: {:error, "This draft is already complete."}

  defp selected_preset(pick, %{"preset" => index}) when is_integer(index) or is_binary(index) do
    with {index, ""} when index >= 0 <- Integer.parse(to_string(index)),
         {skills, name} <- Game.skill_build_for(pick.avatar.role, index),
         true <- same_skills?(skills, pick.skills) do
      name
    else
      _ -> nil
    end
  end

  defp selected_preset(_, %{"preset" => _}), do: nil

  defp selected_preset(pick, _) do
    Enum.find_value(Game.skill_builds_for(pick.avatar.role), fn {skills, name} ->
      if same_skills?(skills, pick.skills), do: name
    end)
  end

  defp same_skills?(left, right), do: MapSet.new(left, & &1.id) == MapSet.new(right, & &1.id)

  def decode_roster(json) when is_binary(json) and byte_size(json) <= 4096 do
    case Jason.decode(json) do
      {:ok, [_, _, _] = picks} -> {:ok, picks}
      _ -> {:error, :invalid_roster}
    end
  end

  def decode_roster(_), do: {:error, :invalid_roster}

  def prepare_run(scope, %{phase: :draft} = run, [_, _, _] = picks, name) do
    with {:ok, run} <- name_team(scope, %{run | picks: []}, name),
         {:ok, run} <-
           Enum.reduce_while(picks, {:ok, run}, fn pick, {:ok, run} ->
             case add_pick(scope, run, pick) do
               {:ok, run} -> {:cont, {:ok, run}}
               {:error, _} = error -> {:halt, error}
             end
           end) do
      team = build_team(run)
      {:ok, if(onboarding?(team), do: opening_match(team), else: refresh_targets(team, team.order))}
    end
  end

  def prepare_run(_, _, _, _), do: {:error, "Choose three different unlocked avatars and valid builds."}

  def name_team(%{user: nil}, %{phase: :draft} = run, _), do: {:ok, Map.put(run, :name, nil)}

  def name_team(%{user: %{}}, %{phase: :draft} = run, value) do
    name = if is_binary(value), do: String.trim(value), else: ""

    if String.length(name) in 3..30,
      do: {:ok, Map.put(run, :name, name)},
      else: {:error, {:team_name, "Use 3–30 characters for your team name."}}
  end

  def name_team(_, run, _), do: {:ok, run}

  # Restarts keep the original builds and go straight back to camp.
  def begin_run(%{phase: :draft, picks: [_, _, _]} = run), do: run |> build_team() |> refresh_targets(run.order)
  def begin_run(run), do: run

  defp build_team(run) do
    run =
      %{run | started_at: NaiveDateTime.utc_now() |> NaiveDateTime.truncate(:second)}
      |> Map.put_new_lazy(:first_team, fn -> Game.TeamRuns.first_team?(run.player_id) end)

    heroes =
      Map.new(Enum.with_index(run.picks, 1), fn {pick, id} ->
        gold = Moba.initial_gold(%{pve_tier: run.pve_tier})
        h = Loadouts.build_loadout(run.catalog, pick.avatar, :radiant, id, gold)
        skills = Enum.uniq_by(pick.skills ++ List.wrap(pick.avatar.ultimate), & &1.code)

        hero = %{
          h.hero
          | name: Map.get(run, :name) || pick.avatar.name,
            skills: skills,
            skill_order: Game.Skills.default_skill_order(skills),
            pve_tier: run.pve_tier,
            inserted_at: run.started_at
        }

        {id, restore(%{h | hero: hero})}
      end)

    sync_progress(%{run | phase: :playing, heroes: heroes})
  end

  # Slot health makes the first knockout quick even if we draw a tank.
  # Keep the level-one skills, initiative and damage rules of the rolled heroes.
  @opening_hp [105, 135, 185]
  defp opening_match(run) do
    excluded = excluded_avatar_codes(run, [])

    opponents =
      run.catalog.avatars
      |> Enum.filter(&(is_nil(&1.level_requirement) && &1.code not in excluded))
      |> Enum.take_random(3)
      |> Enum.zip(@opening_hp)
      |> Enum.with_index(1001)
      |> Enum.map(fn {{avatar, hp}, id} ->
        unit = Loadouts.build_loadout(run.catalog, avatar, :dire, id, 0)
        order = Game.Skills.default_skill_order(unit.hero.skills)
        hero = %{unit.hero | total_hp: hp, bot_difficulty: "moderate", skill_order: order}
        %{unit | hero: hero, auto_buy: false, final_build: []}
      end)

    if length(opponents) == 3 do
      encounter(
        %{run | turns_left: run.turns_left - 1},
        :opening_match,
        run.order,
        opponents,
        "Opening match",
        farm_reward("weak", 0)
      )
    else
      refresh_targets(run, run.order)
    end
  end

  def select(%{phase: :playing} = run, id) when id in [1, 2, 3], do: %{run | selected: id}
  def select(run, _), do: run
  def reward_mode(%{phase: :playing} = run, mode) when mode in [:shared, :focus], do: %{run | reward_mode: mode}
  def reward_mode(run, _), do: run
  def team(run), do: Enum.map(run.order, &run.heroes[&1])
  def pending_skill_heroes(run), do: Enum.filter(team(run), &(&1.hero.skill_levels_available > 0))
  def dead?(h), do: h.hero.pve_state == "dead" || h.hp <= 0
  def roster_alive?(run), do: Enum.all?(team(run), &(!dead?(&1)))
  def can_battle_target?(h), do: !dead?(h) && !Loadouts.max_level?(h.hero)

  def league_turns_ready?(run),
    do: run.turns_left == 0 || Enum.all?(team(run), &Loadouts.max_level?(&1.hero))

  def active_encounter(%{phase: :engagement, encounters: encounters}), do: List.last(encounters)
  def active_encounter(_), do: nil

  def hero_name(_hero, %{name: name}) when is_binary(name), do: name

  def hero_name(%{name: name, avatar: avatar}, %{player_id: player_id}) do
    if name == "Guest ##{player_id}", do: avatar.name, else: name
  end

  def hero_name(%{name: name}, _team), do: name

  def boss_preview(%{phase: :playing} = run) do
    if run.league_tier == Moba.master_league_tier() && run.league_tier < run.goal && league_turns_ready?(run) do
      boss = run.boss || boss(run)

      put_in(
        boss.hero.skills,
        Enum.uniq_by(boss.hero.skills ++ List.wrap(boss.hero.avatar.ultimate), & &1.code)
      )
    end
  end

  def boss_preview(_), do: nil
  def farm_reward(difficulty, tier), do: @reward_multiplier * Moba.pve_battle_rewards(difficulty, tier)

  def onboarding?(%{first_team: true, pve_tier: 0}), do: true
  def onboarding?(_), do: false

  # Losing a target refunds the turn. The first *win* still earns the bonus.
  def opening_reward_pending?(run) do
    onboarding?(run) && !run[:opening_reward_used] && Enum.all?(team(run), &(&1.hero.total_xp_farm == 0))
  end

  def target_xp(run, reward) do
    if run.reward_mode == :shared && opening_reward_pending?(run),
      do: max(reward, length(run.order) * Game.xp_to_next_hero_level(2)),
      else: reward
  end

  def buyback(%{phase: :playing} = run) do
    h = run.heroes[run.selected]
    price = Game.buyback_price(h.hero)

    if dead?(h) && h.hero.gold >= price do
      hero = %{
        h.hero
        | pve_state: "alive",
          buybacks: h.hero.buybacks + 1,
          gold: h.hero.gold - price,
          total_gold_farm: h.hero.total_gold_farm - price
      }

      put_in(run.heroes[h.id], restore(%{h | hero: hero}))
    else
      run
    end
  end

  def buyback(run), do: run

  def can_shard_buyback?(%{phase: :playing} = run) do
    h = run.heroes[run.selected]
    dead?(h) && Game.can_shard_buyback?(h.hero)
  end

  def can_shard_buyback?(_), do: false

  def shard_buyback(run) do
    if can_shard_buyback?(run), do: update_in(run.heroes[run.selected], &revive/1), else: run
  end

  def restart(scope, run) do
    player = Game.get_player!(run.player_id)

    draft(scope, player, run.catalog)
    |> Map.merge(%{
      picks: run.picks,
      reward_mode: run.reward_mode,
      name: Map.get(run, :name),
      opening_reward_used: !opening_reward_pending?(run),
      first_team: run.first_team
    })
    |> begin_run()
  end

  def configure(_scope, %{phase: :playing} = run, operation, value),
    do: Loadouts.configure(run, run.selected, operation, value)

  def configure(_, run, _, _), do: run

  def battle(%{phase: :playing, turns_left: left} = run, target_id) when left > 0 do
    targets = run.targets[run.selected] || []

    target =
      if can_battle_target?(run.heroes[run.selected]) && valid_opponents?(run, targets) do
        Enum.find(targets, &(&1.id == target_id))
      end

    case target do
      nil ->
        run

      target ->
        run = %{run | turns_left: left - 1}

        encounter(
          run,
          :farm,
          [run.selected],
          [target.opponent],
          "#{String.capitalize(target.difficulty)} target",
          target.reward
        )
    end
  end

  def battle(run, _), do: run

  def target_refreshes_left(%{phase: :playing, turns_left: turns, pve_tier: tier} = run)
      when turns > 0 and tier >= 4 do
    if can_battle_target?(run.heroes[run.selected]),
      do: max(0, Moba.refresh_targets_count(tier) - Map.get(run, :target_refreshes_used, 0)),
      else: 0
  end

  def target_refreshes_left(_), do: 0

  def refresh_selected_targets(run) do
    if target_refreshes_left(run) > 0 do
      run
      |> Map.update(:target_refreshes_used, 1, &(&1 + 1))
      |> refresh_targets([run.selected])
    else
      run
    end
  end

  def league(%{phase: :playing, league_tier: tier} = run) do
    cond do
      !league_turns_ready?(run) || !roster_alive?(run) || pending_skill_heroes(run) != [] ->
        run

      tier >= run.goal ->
        run

      tier == Moba.master_league_tier() ->
        boss = boss_preview(run)

        encounter(
          %{run | turns_left: 0, boss: boss, boss_attempts: run.boss_attempts + 1},
          :boss,
          run.order,
          [boss],
          "Roshan · Final challenge",
          @reward_multiplier * Moba.boss_win_bonus()
        )

      true ->
        next = String.replace(Moba.leagues()[tier + 1], " League", "")

        encounter(
          %{run | turns_left: 0, league_attempts: run.league_attempts + 1},
          :league,
          run.order,
          league_opponents(run),
          "#{next} · League challenge",
          @reward_multiplier * Moba.league_win_bonus()
        )
    end
  end

  def league(run), do: run

  def battle_action(_scope, %{phase: :engagement} = run, orders) do
    e = active_encounter(run)
    duel = Combat.step(run.resolution.duel, orders)
    e = %{e | duel: duel, battles: List.replace_at(e.battles, -1, duel.battle)}

    if duel.battle.finished do
      result = Combat.result(duel)

      units =
        Enum.reduce(result.results, e.units, fn {id, resources}, units ->
          Map.update!(units, id, &Map.merge(&1, resources))
        end)

      r = hd(e.remaining.radiant)
      d = hd(e.remaining.dire)
      units = if units[r].hp == 0, do: update_in(units[r].deaths, &(&1 + 1)), else: units
      units = if units[d].hp == 0, do: update_in(units[r].kills, &(&1 + 1)), else: units

      remaining = %{
        radiant: Enum.filter(e.remaining.radiant, &(units[&1].hp > 0)),
        dire: Enum.filter(e.remaining.dire, &(units[&1].hp > 0))
      }

      e = %{e | units: units, remaining: remaining}

      if remaining.radiant != [] && remaining.dire != [] && (units[r].hp == 0 || units[d].hp == 0) do
        next =
          Combat.new_duel(units[hd(remaining.radiant)], units[hd(remaining.dire)],
            type: duel.battle.type,
            initiative: :training
          )

        put_encounter(run, %{e | duel: next, battles: e.battles ++ [next.battle]})
      else
        winner =
          cond do
            remaining.dire == [] && remaining.radiant != [] -> :radiant
            remaining.radiant == [] && remaining.dire != [] -> :dire
            duel.battle.winner_player_id == hd(e.radiant).hero.player.id -> :radiant
            true -> :dire
          end

        finish(run, %{e | status: :finished, winner: winner})
      end
    else
      put_encounter(run, e)
    end
  end

  def battle_action(_, run, _), do: run

  defp encounter(run, kind, ids, opponents, label, reward) do
    run = sync_progress(run)
    # The opener uses the league elimination queue with unboosted HP and energy.
    type = if kind in [:farm, :opening_match], do: "pve", else: "league"
    radiant = Enum.map(ids, &restore(run.heroes[&1], type))
    opponents = if kind == :boss, do: opponents, else: Enum.map(opponents, &restore/1)
    duel = Combat.new_duel(hd(radiant), hd(opponents), type: type, initiative: :training)
    units = Map.new(radiant ++ opponents, &{&1.id, &1})

    e = %{
      turn: run.turn,
      label: label,
      kind: kind,
      league_tier: run.league_tier,
      initiator: if(duel.battle.initiator_id == hd(radiant).id, do: :radiant, else: :dire),
      radiant: radiant,
      dire: opponents,
      units: units,
      remaining: %{radiant: ids, dire: Enum.map(opponents, & &1.id)},
      duel: duel,
      battles: [duel.battle],
      status: :pending,
      winner: nil,
      reward: reward,
      reward_mode: if(kind == :farm, do: run.reward_mode, else: :shared),
      recipient: run.selected
    }

    put_encounter(%{run | phase: :engagement, encounters: [e]}, e)
  end

  defp put_encounter(run, e), do: run |> Map.put(:encounters, [e]) |> Map.put(:resolution, %{duel: e.duel})

  defp finish(run, e) do
    won = e.winner == :radiant

    heroes =
      Enum.reduce(e.radiant, run.heroes, fn h, heroes ->
        unit = e.units[h.id]

        unit =
          if e.kind in [:farm, :opening_match] do
            hero = %{unit.hero | pve_current_turns: run.turns_left}
            defender = hd(e.dire).hero

            winner = if won, do: hero, else: defender
            updates = Game.Training.pve_score_updates(hero, defender, winner)
            unit = %{unit | hero: struct(hero, updates)}

            if !won && unit.hero.pve_state == "alive", do: restore(unit), else: unit
          else
            unit
          end

        Map.put(heroes, h.id, if(unit.hp <= 0, do: fallen(unit), else: unit))
      end)

    turns_left =
      if e.kind in [:farm, :opening_match], do: heroes[hd(e.radiant).id].hero.pve_current_turns, else: run.turns_left

    run = %{run | turns_left: turns_left}

    mode = if e.kind == :farm, do: e.reward_mode, else: :shared
    e = %{e | reward_mode: mode}
    recipients = if mode == :shared, do: run.order, else: [e.recipient]

    opening = won && e.kind in [:farm, :opening_match] && opening_reward_pending?(run)
    xp_pool = if opening, do: target_xp(run, e.reward), else: e.reward
    rewards = if won, do: capped_rewards(heroes, recipients, run.order, e.reward, xp_pool), else: []

    totals = %{
      gold: Enum.sum(Enum.map(rewards, fn {_, r} -> r.gold end)),
      xp: Enum.sum(Enum.map(rewards, fn {_, r} -> r.xp end))
    }

    e = Map.put(e, :reward_totals, totals)

    heroes =
      Enum.reduce(rewards, heroes, fn {id, reward}, heroes ->
        Map.update!(heroes, id, &Loadouts.grant_farm(&1, reward.gold, reward.xp, run.catalog))
      end)

    # Freeze the actual grants for the result and for replays after further training.
    e =
      if opening do
        progress =
          for {id, reward} <- rewards do
            before = run.heroes[id].hero
            after_win = heroes[id].hero

            %{
              id: id,
              xp: reward.xp,
              from_level: before.level,
              level: after_win.level,
              points: after_win.skill_levels_available - before.skill_levels_available
            }
          end

        Map.put(e, :first_victory, progress)
      else
        e
      end

    heroes =
      Map.new(heroes, fn {id, h} ->
        recovered =
          cond do
            e.kind == :opening_match || (won && e.kind == :league) -> revive(h)
            dead?(h) -> fallen(h)
            true -> restore(h)
          end

        {id, recovered}
      end)

    last = %{
      kind: e.kind,
      winner: e.winner,
      label: e.label,
      rewards: rewards,
      mode: mode,
      league_tier: run.league_tier
    }

    run =
      %{run | phase: :playing, heroes: heroes, encounters: [e], turn: run.turn + 1, last_result: last}
      |> Map.delete(:resolution)

    run =
      case e.kind do
        target when target in [:farm, :opening_match] ->
          run

        :league ->
          tier = run.league_tier + if(won, do: 1, else: 0)
          run = %{run | league_tier: tier, league_successes: run.league_successes + if(won, do: 1, else: 0)}

          cond do
            tier >= run.goal ->
              %{run | phase: :finished}

            run.reserve_turns > 0 ->
              %{
                run
                | turns_left: min(Moba.turns_per_tier(), run.reserve_turns),
                  reserve_turns: max(0, run.reserve_turns - Moba.turns_per_tier())
              }

            true ->
              %{run | phase: :finished}
          end

        :boss ->
          cond do
            won ->
              %{run | phase: :finished, league_tier: Moba.max_league_tier()}

            run.boss_attempts >= 2 ->
              %{run | phase: :finished}

            true ->
              boss = e.units[hd(e.dire).id]
              recovery = trunc(Loadouts.max_hp(boss) * Moba.boss_regeneration_multiplier())
              boss = %{boss | hp: min(Loadouts.max_hp(boss), boss.hp + recovery)}
              %{run | boss: boss}
          end
      end

    run |> sync_progress() |> refresh_targets(run.order)
  end

  defp capped_rewards(heroes, recipients, order, gold_pool, xp_pool) do
    gold_capacity = Map.new(heroes, fn {id, h} -> {id, max(0, @max_gold_farm - h.hero.total_gold_farm)} end)
    xp_capacity = Map.new(heroes, fn {id, h} -> {id, Loadouts.xp_capacity(h)} end)
    gold = distribute_reward(gold_pool, recipients, gold_capacity, order, %{})
    xp = distribute_reward(xp_pool, recipients, xp_capacity, order, %{})

    for id <- order, Map.get(gold, id, 0) > 0 || Map.get(xp, id, 0) > 0 do
      {id, %{gold: Map.get(gold, id, 0), xp: Map.get(xp, id, 0)}}
    end
  end

  defp distribute_reward(0, _, _, _, credits), do: credits

  defp distribute_reward(amount, recipients, capacity, order, credits) do
    eligible = Enum.filter(recipients, &(capacity[&1] > 0))

    case eligible do
      [] ->
        if recipients == order,
          do: credits,
          else: distribute_reward(amount, order, capacity, order, credits)

      ids ->
        {remaining, capacity, credits} =
          Enum.reduce(Enum.with_index(ids), {amount, capacity, credits}, fn {id, index}, {left, capacity, credits} ->
            share = div(amount, length(ids)) + if(index < rem(amount, length(ids)), do: 1, else: 0)
            granted = min(share, capacity[id])

            {left - granted, Map.update!(capacity, id, &(&1 - granted)),
             Map.update(credits, id, granted, &(&1 + granted))}
          end)

        distribute_reward(remaining, order, capacity, order, credits)
    end
  end

  defp restore(h, type \\ "pve"),
    do: %{
      h
      | hp: Turns.buffed_total(h.hero, %{type: type}, Loadouts.max_hp(h)),
        energy: Turns.buffed_total(h.hero, %{type: type}, Loadouts.max_energy(h))
    }

  defp revive(h), do: restore(%{h | hero: %{h.hero | pve_state: "alive"}})
  defp fallen(h), do: %{h | hp: 0, energy: 0, hero: %{h.hero | pve_state: "dead"}}

  defp sync_progress(run) do
    heroes =
      Map.new(run.heroes, fn {id, h} ->
        hero = %{
          h.hero
          | league_tier: run.league_tier,
            pve_current_turns: run.turns_left,
            pve_total_turns: run.reserve_turns,
            league_attempts: run.league_attempts,
            league_successes: run.league_successes,
            pve_state: if(dead?(h), do: "dead", else: "alive"),
            inserted_at: run.started_at
        }

        {id, %{h | hero: hero}}
      end)

    %{run | heroes: heroes}
  end

  defp excluded_avatar_codes(%{first_team: true} = run, opponents) do
    Enum.map(team(run) ++ opponents, & &1.hero.avatar.code)
  end

  defp excluded_avatar_codes(_, _), do: []

  # Check both the displayed defender and the unit that will enter combat.
  defp valid_opponents?(run, targets) do
    roster = excluded_avatar_codes(run, [])

    codes =
      for %{defender: %{avatar: %{code: code}}, opponent: %{hero: %{avatar: %{code: code}}}} <- targets,
          is_binary(code) and code not in roster,
          do: code

    length(codes) == length(targets) and (not run.first_team or Enum.uniq(codes) == codes)
  end

  def targets_needing_refresh(%{phase: :playing, turns_left: turns} = run) when turns > 0 do
    Enum.reject(run.order, fn id ->
      targets = run.targets[id]
      match?([_, _, _], targets) && valid_opponents?(run, targets)
    end)
  end

  def targets_needing_refresh(_), do: []

  def refresh_targets(run, ids) do
    Enum.reduce(ids, run, fn id, current ->
      difficulties =
        if run.pve_tier == 0 do
          ["weak", "weak", "moderate"]
        else
          Targets.difficulty_counts(run.pve_tier)
          |> Tuple.to_list()
          |> Enum.zip(["weak", "moderate", "strong"])
          |> Enum.flat_map(fn {count, difficulty} -> List.duplicate(difficulty, div(count, 3)) end)
        end

      current = put_in(current.targets[id], [])

      Enum.reduce(difficulties, current, fn difficulty, acc ->
        sequence = acc.target_sequence + 1
        bots = for target <- acc.targets[id], target.bot_id, do: target.bot_id
        excluded = excluded_avatar_codes(acc, Enum.map(acc.targets[id], & &1.opponent))
        candidate = Targets.team_candidate(acc.heroes[id].hero, difficulty, acc.unlocked_codes, bots, excluded)

        opponent =
          if candidate,
            do: wrap_opponent(candidate, 1000 + sequence),
            else: fallback_opponent(acc, acc.heroes[id], difficulty, 1000 + sequence, excluded)

        target = %{
          id: sequence,
          difficulty: difficulty,
          defender: opponent.hero,
          opponent: opponent,
          reward: farm_reward(difficulty, run.pve_tier),
          bot_id: candidate && candidate.id
        }

        %{acc | target_sequence: sequence} |> update_in([:targets, id], &(&1 ++ [target]))
      end)
    end)
  end

  defp wrap_opponent(hero, id) do
    hero = %{hero | id: id, player: %Player{id: -2, current_immortal_streak: 0}, player_id: nil}

    %{
      id: id,
      side: :dire,
      hero: hero,
      hp: hero.total_hp + hero.item_hp,
      energy: hero.total_mp + hero.item_mp,
      kills: 0,
      deaths: 0,
      inventory: [],
      auto_buy: false,
      final_build: []
    }
  end

  defp fallback_opponent(run, fighter, difficulty, id, excluded) do
    avatar =
      run.catalog.avatars
      |> Enum.filter(&(is_nil(&1.level_requirement) or &1.code in run.unlocked_codes))
      |> Enum.reject(&(&1.code in excluded))
      |> Enum.random()

    h = Loadouts.build_loadout(run.catalog, avatar, :dire, id)

    offset =
      case difficulty do
        "weak" -> -1200
        "moderate" -> -600
        _ -> 1200
      end

    h =
      h
      |> Loadouts.grant_farm(
        max(0, fighter.hero.total_gold_farm + offset),
        max(0, fighter.hero.total_xp_farm + offset),
        run.catalog
      )
      |> Loadouts.automate_skills(run.catalog)

    scale = if difficulty == "weak", do: 0.65, else: 1.0

    %{
      h
      | hero: %{
          h.hero
          | bot_difficulty: difficulty,
            total_hp: round(h.hero.total_hp * scale),
            atk: max(1, round(h.hero.atk * scale))
        }
    }
    |> restore()
  end

  defp league_opponents(run) do
    tier = run.league_tier
    last = Leagues.max_league_step_for(tier)
    {last_level, _} = Leagues.defender_profile(tier, last)
    level_bonus = max(0, league_farm_level(run) - last_level)

    # Solo starts at step 1. The Silver challenge uses step 0 to fill its third slot.
    (last - 2)..last
    |> Enum.with_index(2000)
    |> Enum.reduce([], fn {step, id}, opponents ->
      {level, difficulty} = Leagues.defender_profile(tier, step)
      excluded = excluded_avatar_codes(run, opponents)
      opponents ++ [league_opponent(run, level + level_bonus, difficulty, id, excluded)]
    end)
  end

  defp league_opponent(run, level, difficulty, id, excluded) do
    case Leagues.defender_for_level(-1, level, difficulty, excluded) do
      nil ->
        avatar = run.catalog.avatars |> Enum.reject(&(&1.code in excluded)) |> Enum.random()
        xp = Enum.sum(Enum.map(2..level, &Game.xp_to_next_hero_level/1))
        league_tier = Leagues.league_tier_for(level)
        gold = 4800 * league_tier + if(difficulty == "strong", do: 2400, else: 1200)
        unit = Loadouts.build_loadout(run.catalog, avatar, :dire, id)
        unit = %{unit | hero: %{unit.hero | bot_difficulty: difficulty, league_tier: league_tier}}
        unit |> Loadouts.grant_farm(gold, xp, run.catalog) |> Loadouts.automate_skills(run.catalog) |> restore()

      candidate ->
        candidate
        |> Repo.preload([:avatar, :items, :skin, skills: SkillQuery.ordered()])
        |> wrap_opponent(id)
    end
  end

  defp league_farm_level(run) do
    farms = Enum.map(team(run), &(&1.hero.total_gold_farm + &1.hero.total_xp_farm))
    average = div(Enum.sum(farms), length(farms))
    # Use the same Gold/XP scale as normal targets, then anchor the final opponent to that farm.
    farm = div(Enum.max(farms) + average, 4)

    {level, _} =
      Enum.reduce_while(2..30, {1, farm}, fn next, {level, remaining} ->
        cost = Game.xp_to_next_hero_level(next)

        if remaining >= cost,
          do: {:cont, {next, remaining - cost}},
          else: {:halt, {level, remaining}}
      end)

    level
  end

  defp boss(run) do
    avatar = Game.Avatars.boss!() |> Repo.preload(:ultimate)
    skills = Game.Skills.boss!()
    catalog = %{run.catalog | builds: Map.put(run.catalog.builds, avatar.id, %{skills: skills, items: []})}
    h = Loadouts.build_loadout(catalog, avatar, :dire, 3000)

    %{
      h
      | hero: %{
          h.hero
          | name: "Roshan",
            bot_difficulty: "boss",
            level: 25,
            total_hp: 10_000,
            items: [],
            gold: 0,
            item_hp: 0,
            item_mp: 0,
            item_atk: 0,
            item_power: 0,
            item_armor: 0,
            item_speed: 0,
            skill_order: Enum.filter(skills, &(!&1.passive)) |> Enum.map(& &1.code)
        },
        auto_buy: false,
        inventory: []
    }
    |> restore()
  end
end
