defmodule MobaWeb.V2.Components.CombatScene do
  @moduledoc "Presentation data for the combat stage, built exclusively from saved engine turns."

  alias MobaWeb.V2.Components.GameHelpers, as: GH
  alias MobaWeb.V2.Components.TooltipComponents, as: TT
  alias Moba.Engine.Schema.Battler
  alias Moba.Game.Items
  @generic_effects ~w(stunned silenced disarmed invulnerable physically_invulnerable charging evade)
  @training_statuses ~w(stunned silenced disarmed evaded miss charging invulnerable physically_invulnerable
                        inneffectable immortal executed null_armor undisarmable)a

  # Only the starting resources and base stats belong on screen before the
  # first hit. The rest of a saved battler already includes the cast's effects.
  def opening_turn(first) do
    %{attacker: opening_battler(first.attacker), defender: opening_battler(first.defender)}
  end

  def build(battle, initial, next_turn, player) do
    initial = initial || next_turn
    last = List.last(battle.turns) || initial
    resources = resources(next_turn, battle.turns)
    training? = battle.type in ["pve", "league"]

    units =
      for {side, hero, owner} <- [
            {"left", battle.attacker, battle.attacker_player_id},
            {"right", battle.defender, battle.defender_player_id}
          ] do
        battler = find_battler(last, hero.id, owner)
        prepared = find_battler(next_turn, hero.id, owner)

        Map.merge(vitals(battler, resources), %{
          side: side,
          id: hero.id,
          name: hero.name,
          avatar: hero.avatar.name,
          code: hero.avatar.code,
          art: if(training?, do: GH.training_background_url(hero), else: GH.background_url(hero)),
          portrait: if(training?, do: GH.training_portrait_url(hero.avatar), else: GH.image_url(hero.avatar)),
          level: battler.level,
          build: build_details(hero, prepared, battle),
          you: not is_nil(owner) && player && player.id == owner
        })
      end

    events =
      battle.turns
      |> Enum.zip([initial | battle.turns])
      |> Enum.map(fn {turn, previous} -> event(battle, turn, previous, resources) end)

    your_turn = player && next_turn.attacker.player_id == player.id

    %{
      id: battle.id,
      context: battle_context(battle),
      initiator: Map.get(battle.initiator, :name, ""),
      finished: battle.finished || false,
      winner: winner_side(battle),
      next: side_for(battle, next_turn.attacker),
      status:
        cond do
          battle.finished && is_nil(battle.winner_id) -> "Draw"
          battle.finished -> "#{battle.winner.name} wins"
          your_turn -> "Your turn"
          true -> "Waiting for #{next_turn.attacker.name}"
        end,
      units: units,
      events: events
    }
  end

  defp build_details(hero, prepared, battle) do
    snapshot = battle.loadouts[to_string(hero.id)]

    {skills, items} =
      if snapshot do
        loadout = GH.match_hero_loadout(hero, [battle])
        {loadout.skills, Moba.Game.Items.item_slots(loadout)}
      else
        {prepared.active_skills ++ prepared.passive_skills,
         Enum.uniq_by(prepared.active_items ++ prepared.passive_items, & &1.id)}
      end

    %{
      tier: hero.league_tier || 0,
      difficulty: Map.get(%{"weak" => "Easy", "moderate" => "Medium", "strong" => "Hard"}, hero.bot_difficulty, ""),
      skills:
        skills
        |> Enum.sort_by(&{&1.ultimate || false, &1.passive || false, &1.name})
        |> Enum.map(&build_resource(&1, :skill)),
      items: Enum.map(items, &build_resource(&1, :item))
    }
  end

  defp build_resource(%{forged_epic: epic} = item, :item) do
    cooldown_codes =
      case Items.activation(item) do
        nil -> []
        activation -> Enum.map(activation.components, & &1.code)
      end

    passive_cooldown_codes =
      for %{active: false, passive: true, cooldown: cooldown, code: code} <- Items.slot_items(item),
          is_integer(cooldown) && cooldown > 0,
          do: code

    item
    |> Map.delete(:forged_epic)
    |> build_resource(:item)
    |> Map.merge(%{
      name: GH.item_display_name(item),
      tooltip: TT.item_tooltip(item),
      forgedEpic: GH.image_url(epic),
      cooldownCodes: cooldown_codes,
      passiveCooldownCodes: passive_cooldown_codes
    })
  end

  defp build_resource(resource, type) do
    %{
      id: resource.id,
      code: resource.code,
      name: resource.name,
      image: GH.image_url(resource) || "/images/default_skill.png",
      tooltip: if(type == :skill, do: TT.skill_tooltip(resource), else: TT.item_tooltip(resource))
    }
  end

  defp event(battle, turn, previous, resources) do
    actor = side_for(battle, turn.attacker)
    target = if actor == "left", do: "right", else: "left"
    before = states(battle, previous, resources)
    after_turn = states(battle, turn, resources)
    loss = max(before[target].hp - after_turn[target].hp, 0)

    critical =
      Enum.any?(turn.attacker.effects, fn effect ->
        effect["resource"] in ["crystalys", "daedalus"] && effect["key"] == "turn_power" &&
          is_number(effect["value"]) && effect["value"] > 0
      end)

    flag =
      cond do
        turn.attacker.stunned -> "Stunned"
        turn.attacker.charging -> "Charging"
        turn.defender.evaded -> "Evaded"
        turn.attacker.miss -> "Miss"
        loss == 0 && (turn.defender.invulnerable || turn.defender.physically_invulnerable) -> "Guarded"
        critical -> "Critical"
        turn.defender.current_hp <= 0 -> "Finishing blow"
        true -> nil
      end

    skill = turn.skill || Moba.basic_attack()
    action = if turn.item, do: "#{skill.name} + #{GH.item_display_name(turn.item)}", else: skill.name
    descriptions = Moba.Engine.effect_descriptions(turn)

    event = %{
      number: turn.number,
      actor: actor,
      target: target,
      name: turn.attacker.name,
      skill: if(turn.attacker.stunned, do: "Cannot act", else: action),
      code: skill.code,
      ultimate: Map.get(skill, :ultimate, false),
      image: GH.image_url(skill),
      damage: max(round(turn.defender.damage || 0), loss),
      tooltip: tooltip(action, Enum.map_join(descriptions, "\n", &elem(&1, 1))),
      kind: if(skill.code == "basic_attack", do: "physical", else: "spell"),
      flag: flag,
      cues: skill_cues(turn, actor, target, skill.code, resources),
      itemCues: item_cues(turn, actor, target),
      effects: effects(descriptions, skill.code, resources),
      before: before,
      after: after_turn,
      summary:
        cond do
          turn.attacker.stunned -> "#{turn.attacker.name} is stunned · cannot attack"
          flag in ["Evaded", "Miss", "Guarded"] -> "#{turn.attacker.name} used #{action} · #{flag}"
          loss > 0 -> "#{turn.attacker.name} used #{action} · −#{loss} HP"
          true -> "#{turn.attacker.name} used #{action}"
        end
    }

    if battle.type in ["pve", "league"] do
      Map.merge(event, %{
        details: Enum.map(descriptions, fn {_, text} -> String.replace(text, ~r/\[\/?\w+\]/, "") end),
        signals: training_signals(turn, previous, actor, target)
      })
    else
      event
    end
  end

  # A forged slot may contain two activations, or just one and a passive.
  # The engine records passive hits on their recipient, sometimes under
  # several keys. Only a resolved proc (never ownership) plays an effect.
  defp item_cues(turn, actor, target) do
    active =
      case turn.item do
        nil -> []
        %{forged_epic: _} = slot -> Enum.filter(Items.slot_items(slot), & &1.active)
        item -> [item]
      end

    casts = Enum.map(active, &%{code: &1.code, side: actor, phase: :active})

    procs =
      for battler <- [turn.attacker, turn.defender],
          %{"resource" => code, "key" => key} = effect <- battler.effects,
          !effect["paused"] && !effect["resumed"],
          side = item_owner(code, to_string(key), actor, target) do
        %{code: code, side: side, phase: :passive}
      end

    Enum.uniq_by(casts ++ procs, &{&1.side, &1.code})
  end

  defp item_owner(code, key, actor, target) do
    case {code, key} do
      {"vanguard", "damage"} -> target
      {ward, "inneffectable"} when ward in ~w(linkens_sphere bkb) -> target
      {debuff, "hp_regen"} when debuff in ~w(bloodstone silver_edge) -> target
      {"ring_of_tarrasque", "hp_regen"} -> actor
      {regen, "mp_regen"} when regen in ~w(sages_mask soul_booster) -> actor
      {strike, "damage"} when strike in ~w(shadow_blade silver_edge maelstrom diffusal_blade) -> actor
      {pierce, "turn_armor"} when pierce in ~w(assault_cuirass daedalus) -> actor
      {"scythe_of_vyse", "turn_power"} -> actor
      _ -> nil
    end
  end

  # Control effects stay on the battler until that hero's next action. Sound
  # them on application only, after immunity and dispels have been resolved.
  defp training_signals(turn, previous, actor, target) do
    applied =
      for {side, battler} <- [{actor, turn.attacker}, {target, turn.defender}],
          prior = find_battler(previous, battler.hero_id, battler.player_id),
          field <- @training_statuses,
          Map.get(battler, field),
          turn.number == 1 || !Map.get(prior, field) do
        %{side: side, code: Atom.to_string(field)}
      end

    interrupted =
      (turn.attacker.stunned || turn.attacker.silenced) &&
        Enum.any?(turn.attacker.effects, &(&1["key"] in [:charging, "charging"] && &1["value"] == false))

    if interrupted, do: [%{side: actor, code: "interrupted"} | applied], else: applied
  end

  # The text log groups both heroes together and omits some effect keys.
  # Retain the source of passive and delayed animations before that grouping.
  defp skill_cues(turn, actor, target, primary, resources) do
    cues =
      for {side, battler} <- [{actor, turn.attacker}, {target, turn.defender}],
          %{"resource" => code, "key" => key} = effect <- battler.effects,
          !effect["paused"] && !effect["resumed"],
          {source, phase} <- [skill_cue(code, to_string(key), side, actor, target, primary)],
          # An item such as Dagon can also change damage type during a copied spell.
          phase != :repeat || is_struct(resources[code], Moba.Game.Schema.Skill),
          uniq: true do
        %{side: source, code: code, phase: phase}
      end

    # Refreshing a bleed can also deal damage during the same turn.
    Enum.reject(cues, &(&1.phase == :pulse && %{&1 | phase: :trigger} in cues))
  end

  defp skill_cue(code, key, side, actor, target, primary) do
    case {code, key} do
      {"battle_trance", "immortal"} ->
        {side, :trigger}

      {"phase_shift", "invulnerable"} ->
        {target, :trigger}

      {"counter_helix", "damage"} ->
        {target, :trigger}

      {"boss_spell_block", "inneffectable"} ->
        {target, :trigger}

      {"boss_bash", "stunned"} ->
        {actor, :trigger}

      {"boss_ult", "battle_armor"} ->
        {actor, :trigger}

      {"coup", "turn_armor"} ->
        {actor, :trigger}

      {"jinada", "turn_armor"} ->
        {actor, :trigger}

      {"feast", "hp_regen"} ->
        {actor, :trigger}

      {"fiery_soul", "battle_power"} ->
        {actor, :trigger}

      {"fury_swipes", "debuffs"} ->
        {actor, :trigger}

      {"borrowed_time", "hp_regen"} ->
        {target, :trigger}

      {"rupture", "damage"} when side == actor ->
        {target, :trigger}

      # Shadow Word can heal at full HP or land alongside an unrelated heal.
      # Use the actual roll, independent of the net HP change on this turn.
      {"shadow_word", "buffs"} ->
        {actor, :heal}

      {"shadow_word", "hp_regen"} ->
        {actor, :restore}

      {trap, "damage"} when trap in ~w(dream_coil remote_mines psionic_trap) ->
        {actor, :release}

      {^primary, _} ->
        nil

      {_, "damage_type"} when primary in ~w(spell_steal rearm) ->
        {actor, :repeat}

      {pulse, "damage"} when pulse in ~w(pulse_nova elder_dragon_form doom fury_swipes shadow_word) ->
        {actor, :pulse}

      _ ->
        nil
    end
  end

  defp resources(next_turn, turns) do
    battlers = [next_turn.attacker, next_turn.defender]

    pools =
      Enum.flat_map(battlers, fn battler ->
        battler.active_skills ++ battler.passive_skills ++ battler.active_items ++ battler.passive_items
      end)

    ([Moba.basic_attack(), Moba.evade()] ++ pools ++ Enum.flat_map(turns, &[&1.skill, &1.item]))
    |> Enum.flat_map(fn
      nil -> []
      %{forged_epic: _} = slot -> Items.slot_items(slot)
      resource -> [resource]
    end)
    |> Map.new(&{&1.code, &1})
  end

  defp effects(descriptions, skill_code, resources) do
    descriptions
    |> Enum.reject(fn {code, _} -> code == skill_code || code in @generic_effects end)
    |> Enum.map(fn {code, description} ->
      resource = Map.get(resources, code)
      name = if resource, do: resource.name, else: code |> String.replace("_", " ") |> String.capitalize()

      %{
        code: code,
        name: name,
        image: source_image(resource),
        tooltip: tooltip(name, description),
        description: String.replace(description, ~r/\[\/?\w+\]/, "")
      }
    end)
  end

  defp tooltip(name, description) do
    name = name |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()
    description = description |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()
    "<h3>#{name}</h3>#{TT.formatted_effect_tooltip(description)}"
  end

  defp opening_battler(battler) do
    %Battler{
      hero_id: battler.hero_id,
      player_id: battler.player_id,
      level: battler.level,
      current_hp: battler.starting_hp || battler.total_hp,
      current_mp: battler.starting_mp || battler.total_mp,
      total_hp: battler.total_hp,
      total_mp: battler.total_mp,
      speed: battler.speed,
      atk: battler.base_atk,
      base_atk: battler.base_atk,
      armor: battler.base_armor,
      base_armor: battler.base_armor,
      power: battler.base_power,
      base_power: battler.base_power
    }
  end

  defp states(battle, turn, resources) do
    %{
      "left" => vitals(find_battler(turn, battle.attacker_id, battle.attacker_player_id), resources),
      "right" => vitals(find_battler(turn, battle.defender_id, battle.defender_player_id), resources)
    }
  end

  defp find_battler(turn, hero_id, player_id),
    do: Enum.find([turn.attacker, turn.defender], &(&1.hero_id == hero_id && &1.player_id == player_id))

  defp vitals(battler, resources) do
    %{
      hp: max(0, min(round(battler.current_hp), battler.total_hp)),
      maxHp: max(battler.total_hp, 1),
      mp: max(0, min(round(battler.current_mp), battler.total_mp)),
      maxMp: max(battler.total_mp, 0),
      cooldowns: display_cooldowns(battler),
      delayed: battler.delayed_skill_code || (battler.delayed_skill && battler.delayed_skill.code),
      barrier:
        cond do
          battler.invulnerable -> "all"
          battler.physically_invulnerable -> "physical"
          true -> nil
        end,
      statuses: %{
        stunned: battler.stunned || false,
        silenced: battler.silenced || false,
        disarmed: battler.disarmed || false
      },
      combatStats: [
        combat_stat("attack", "Attack", battler.atk, battler.base_atk, "Current Attack"),
        combat_stat(
          "power",
          "Power",
          battler.power,
          battler.base_power,
          "Damage/Regen Buff: #{round((battler.total_buff - battler.pierce_buff) * 100)}%"
        ),
        combat_stat(
          "armor",
          "Armor",
          battler.armor,
          battler.base_armor,
          if((battler.armor || 0) < 0,
            do: "Extra Damage Taken: #{round(battler.pierce_buff * 100)}%",
            else: "Damage Reduction: #{round(battler.total_reduction * 100)}%"
          )
        ),
        combat_stat("speed", "Speed", battler.speed, battler.speed, "Initiative")
      ],
      activeEffects: active_effects(battler, resources)
    }
  end

  defp display_cooldowns(battler) do
    current = Map.new(battler.cooldowns || %{}, fn {code, remaining} -> {code, max(remaining + 1, 0)} end)
    upcoming = Map.new(battler.future_cooldowns || %{}, fn {code, remaining} -> {code, max(remaining, 0)} end)
    Map.merge(current, upcoming, fn _code, current, upcoming -> max(current, upcoming) end)
  end

  defp active_effects(battler, resources) do
    flags =
      for field <- [:stunned, :silenced, :disarmed, :invulnerable, :physically_invulnerable, :charging],
          Map.get(battler, field),
          code = status_source(battler, field),
          resource = Map.get(resources, code),
          not is_nil(resource) do
        name = resource.name
        state = field |> Atom.to_string() |> String.replace("_", " ")
        description = "#{battler.name}: #{state} from #{name}."

        %{
          code: resource.code,
          name: name,
          duration: nil,
          kind: "status",
          image: source_image(resource),
          description: description,
          tooltip: tooltip(name, description)
        }
      end

    buffs =
      [{battler.buffs ++ battler.defender_buffs, "buff"}, {battler.debuffs ++ battler.attacker_debuffs, "debuff"}]
      |> Enum.flat_map(fn {buffs, kind} ->
        for buff <- buffs, duration = Map.get(buff, "duration") || Map.get(buff, :duration) || 0, duration > 0 do
          code =
            Map.get(buff, "resource_code") || Map.get(buff, :resource_code) ||
              Map.get(Map.get(buff, :resource) || %{}, :code) || "effect"

          resource = Map.get(resources, code)
          name = if resource, do: resource.name, else: code |> String.replace("_", " ") |> String.capitalize()
          remaining = "#{duration} #{if duration == 1, do: "turn", else: "turns"} remaining."

          description =
            if resource,
              do: "Active on #{battler.name}. #{remaining} #{Map.get(resource, :description) || ""}",
              else: "Active on #{battler.name}. #{remaining}"

          %{
            code: code,
            name: name,
            duration: duration,
            kind: kind,
            image: source_image(resource),
            description: description,
            tooltip: tooltip(name, description)
          }
        end
      end)
      |> Enum.sort_by(& &1.duration, :desc)
      |> Enum.uniq_by(& &1.code)

    Enum.reduce(flags, buffs, fn flag, effects ->
      case Enum.find_index(effects, &(&1.code == flag.code)) do
        nil -> [flag | effects]
        index -> List.update_at(effects, index, &Map.update!(&1, :tooltip, fn text -> text <> flag.tooltip end))
      end
    end)
  end

  defp source_image(%{code: "basic_attack"} = resource), do: GH.image_url(resource)
  defp source_image(%{image: image} = resource) when not is_nil(image), do: GH.image_url(resource)
  defp source_image(_), do: nil

  defp status_source(battler, field) do
    effect =
      Enum.find(Enum.reverse(battler.effects), fn effect ->
        to_string(effect["key"]) == Atom.to_string(field) && effect["value"] not in [nil, false, "false", 0] &&
          effect["resource"] not in @generic_effects
      end)

    cond do
      effect -> effect["resource"]
      field == :charging -> battler.double_skill_code || battler.delayed_skill_code
      true -> nil
    end
  end

  def display_effects(event, active) do
    primary = event && event.code
    triggered = if event, do: event.effects, else: []

    merged =
      Enum.map(triggered, fn effect ->
        case Enum.find(active, &(&1.code == effect.code)) do
          nil ->
            Map.merge(effect, %{duration: nil, kind: "triggered"})

          ongoing ->
            Map.merge(effect, %{
              duration: ongoing.duration,
              kind: ongoing.kind,
              tooltip: effect.tooltip <> ongoing.tooltip
            })
        end
      end)

    merged ++
      Enum.reject(active, fn effect -> effect.code == primary || Enum.any?(triggered, &(&1.code == effect.code)) end)
  end

  defp combat_stat(key, name, value, base, detail) do
    value = round(value || 0)
    base = round(base || 0)
    modifier = value - base

    %{
      key: key,
      name: name,
      value: value,
      modifier: modifier,
      tooltip: "#{name}: #{value}. Base: #{base}. Modifier: #{if modifier > 0, do: "+"}#{modifier}. #{detail}"
    }
  end

  defp side_for(battle, battler) do
    if battler.hero_id == battle.attacker_id && battler.player_id == battle.attacker_player_id,
      do: "left",
      else: "right"
  end

  defp winner_side(%{winner_id: nil}), do: nil

  defp winner_side(%{attacker_id: attacker, defender_id: defender} = battle) when attacker != defender,
    do: if(battle.winner_id == attacker, do: "left", else: "right")

  defp winner_side(battle),
    do:
      if(battle.winner_id == battle.attacker_id && battle.winner_player_id == battle.attacker_player_id,
        do: "left",
        else: "right"
      )

  defp battle_context(%{type: "match", match: %{team_size: size}}), do: "Arena · #{size}v#{size}"
  defp battle_context(battle), do: context(battle.type)

  defp context("league"), do: "League challenge"
  defp context("duel"), do: "Arena · 1v1"
  defp context("match"), do: "Arena · 3v3"
  defp context(_), do: "Training battle"
end
