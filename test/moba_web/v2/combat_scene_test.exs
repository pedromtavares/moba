defmodule MobaWeb.V2.CombatSceneTest do
  use ExUnit.Case, async: true

  alias Moba.Engine.Schema.{Battle, Battler, Turn}
  alias Moba.Game.Schema.{Avatar, Hero, Item, Skill}
  alias MobaWeb.V2.Components.{CombatScene, GameHelpers}

  setup do
    left = %Battler{
      hero_id: 1,
      player_id: 10,
      name: "Champion",
      level: 10,
      current_hp: 900,
      total_hp: 1000,
      current_mp: 100,
      total_mp: 200
    }

    right = %Battler{
      hero_id: 2,
      player_id: 20,
      name: "Challenger",
      level: 10,
      current_hp: 800,
      total_hp: 1000,
      current_mp: 0,
      total_mp: 0
    }

    initial = %Turn{attacker: left, defender: right}

    battle = %Battle{
      id: 1,
      type: "duel",
      finished: false,
      attacker_id: 1,
      attacker_player_id: 10,
      defender_id: 2,
      defender_player_id: 20,
      attacker: hero(1),
      defender: hero(2),
      turns: []
    }

    %{initial: initial, battle: battle}
  end

  test "saved action sequence retains side identity, net damage, healing and active items", %{
    initial: initial,
    battle: battle
  } do
    first = %{
      initial
      | number: 1,
        skill: Moba.basic_attack(),
        item: %{code: "dagon", name: "Dagon", image: nil},
        attacker: %{initial.attacker | current_hp: 950},
        defender: %{
          initial.defender
          | current_hp: 500,
            effects: [
              %{"resource" => "basic_attack", "key" => "damage", "value" => 200, "priority" => 0},
              %{"resource" => "dagon", "key" => "damage", "value" => 100, "priority" => 1}
            ]
        }
    }

    second = %Turn{
      number: 2,
      attacker: %{first.defender | current_hp: 510},
      defender: %{first.attacker | current_hp: 700}
    }

    scene = CombatScene.build(%{battle | turns: [first, second]}, initial, initial, %{id: 10})
    [attack, reply] = scene.events
    assert attack.actor == "left"
    assert attack.skill == "Basic Attack + Dagon"
    assert attack.itemCues == [%{side: "left", code: "dagon", phase: :active}]
    assert attack.before["left"].hp == 900
    assert attack.after["left"].hp == 950
    assert attack.summary == "Champion used Basic Attack + Dagon · −300 HP"
    assert [%{code: "dagon", name: "Dagon", description: description}] = attack.effects
    assert description =~ "100"
    refute description =~ "[damage]"
    assert reply.actor == "right"
    assert reply.before["left"].hp == 950
    assert reply.after["left"].hp == 700
    assert Enum.map(scene.units, & &1.hp) == [700, 510]
  end

  test "all battles keep each reaction with its caster even when the turn changes sides", %{
    battle: battle,
    initial: initial
  } do
    effect = fn code, key, value ->
      %{"resource" => code, "key" => key, "value" => value, "priority" => 1}
    end

    # A delayed skill belongs to the hero who set it, including during the
    # other hero's turn. A retaliatory effect is logged on its victim.
    first = %{
      initial
      | number: 1,
        defender: %{initial.defender | delayed_skill_code: "remote_mines"}
    }

    second = %Turn{
      number: 2,
      attacker: %{
        initial.defender
        | effects: [
            effect.("counter_helix", "damage", 20),
            Map.put(effect.("fiery_soul", "battle_power", 2), "paused", true)
          ]
      },
      defender: %{
        initial.attacker
        | effects: [
            effect.("remote_mines", "damage", 100),
            effect.("remote_mines", "damage", 40),
            effect.("fury_swipes", "damage", 12),
            effect.("fury_swipes", "debuffs", 1)
          ]
      }
    }

    battle = %{battle | turns: [first, second]}

    for mode <- ~w(pve league duel) do
      scene = CombatScene.build(%{battle | type: mode}, initial, initial, %{id: 10})
      [setup, reply] = scene.events
      assert setup.after["right"].delayed == "remote_mines"
      assert reply.before["right"].delayed == "remote_mines"
      assert is_nil(reply.after["right"].delayed)
      assert reply.actor == "right"

      assert reply.cues == [
               %{side: "left", code: "counter_helix", phase: :trigger},
               %{side: "right", code: "remote_mines", phase: :release},
               %{side: "right", code: "fury_swipes", phase: :trigger}
             ]
    end
  end

  test "item effects follow actual procs, including defensive reactions and delayed healing theft", %{
    initial: initial,
    battle: battle
  } do
    effect = fn code, key, value ->
      %{"resource" => code, "key" => key, "value" => value, "priority" => 1}
    end

    slot =
      %Item{code: "scythe_of_vyse", name: "Scythe", active: true, passive: true}
      |> Map.put(:forged_epic, %Item{code: "maelstrom", name: "Maelstrom", active: false, passive: true})

    attacker = %{
      initial.defender
      | effects: [
          effect.("scythe_of_vyse", :turn_power, 10),
          effect.("bloodstone", "hp_regen", -5),
          Map.put(effect.("ring_of_tarrasque", "hp_regen", 4), "paused", true)
        ]
    }

    defender = %{
      initial.attacker
      | effects: [
          effect.("vanguard", "damage", -10),
          effect.("diffusal_blade", "mp_burn", 4),
          effect.("diffusal_blade", "damage", 10),
          effect.("bloodstone", "hp_regen", 5),
          Map.put(effect.("silver_edge", "hp_regen", -5), "resumed", true)
        ]
    }

    turn = %Turn{number: 1, item: slot, attacker: attacker, defender: defender}
    [event] = CombatScene.build(%{battle | turns: [turn]}, initial, initial, nil).events

    assert event.itemCues == [
             %{code: "scythe_of_vyse", side: "right", phase: :active},
             %{code: "bloodstone", side: "left", phase: :passive},
             %{code: "vanguard", side: "left", phase: :passive},
             %{code: "diffusal_blade", side: "right", phase: :passive}
           ]
  end

  test "training sounds resolved statuses once and distinguishes an interrupted charge", %{
    battle: battle,
    initial: initial
  } do
    stopped = %{"resource" => "illuminate", "key" => "charging", "value" => false, "priority" => 1}
    blocked = %{"resource" => "walrus_punch", "key" => "stunned", "value" => true, "priority" => 1}

    first = %{initial | number: 1, defender: %{initial.defender | silenced: true, disarmed: true}}

    second = %Turn{
      number: 2,
      attacker: %{first.defender | effects: [stopped]},
      defender: %{initial.attacker | effects: [blocked], inneffectable: true, stunned: false}
    }

    battle = %{battle | turns: [first, second]}

    for mode <- ~w(pve league) do
      [hit, counter] = CombatScene.build(%{battle | type: mode}, initial, initial, %{id: 10}).events
      assert hit.signals == [%{side: "right", code: "silenced"}, %{side: "right", code: "disarmed"}]
      assert counter.signals == [%{side: "right", code: "interrupted"}, %{side: "left", code: "inneffectable"}]
    end

    refute Enum.any?(CombatScene.build(battle, initial, initial, %{id: 10}).events, &Map.has_key?(&1, :signals))
  end

  test "bleed ticks, auto-survival and copied abilities play once on the correct side", %{
    battle: battle,
    initial: initial
  } do
    previous = %{initial | number: 1, skill: %Skill{code: "laguna_blade", name: "Laguna Blade"}}

    turn = %{
      initial
      | number: 2,
        item: %Item{code: "dagon", name: "Dagon"},
        skill: %{code: "spell_steal", name: "Spell Steal", image: nil, ultimate: true},
        defender: %{
          initial.defender
          | effects: [
              %{"resource" => "fury_swipes", "key" => "damage", "value" => 12, "priority" => 1},
              %{"resource" => "laguna_blade", "key" => "damage_type", "value" => "pure", "priority" => 1},
              %{"resource" => "dagon", "key" => "damage_type", "value" => "magic", "priority" => 1},
              %{"resource" => "battle_trance", "key" => "immortal", "value" => true, "priority" => 1}
            ]
        }
    }

    scene = CombatScene.build(%{battle | type: "league", turns: [previous, turn]}, initial, initial, %{id: 10})
    assert [_, %{ultimate: true, cues: cues}] = scene.events
    refute Enum.any?(cues, &(&1.code == "dagon"))
    assert %{side: "left", code: "fury_swipes", phase: :pulse} in cues
    assert %{side: "left", code: "laguna_blade", phase: :repeat} in cues
    assert %{side: "right", code: "battle_trance", phase: :trigger} in cues
  end

  test "Shadow Word separates the rolled buff from ongoing heal and damage ticks", %{initial: initial, battle: battle} do
    skill = %Skill{code: "shadow_word", name: "Shadow Word"}
    effect = fn key -> %{"resource" => skill.code, "key" => key, "value" => 1, "priority" => 1} end

    cast = %{initial | number: 1, skill: skill, attacker: %{initial.attacker | effects: [effect.("buffs")]}}

    tick = %{
      initial
      | number: 2,
        attacker: %{initial.attacker | effects: [effect.("hp_regen")]},
        defender: %{initial.defender | effects: [effect.("damage")]}
    }

    scene = CombatScene.build(%{battle | turns: [cast, tick]}, initial, initial, %{id: 10})
    assert [first, next] = scene.events
    assert first.cues == [%{side: "left", code: "shadow_word", phase: :heal}]
    assert Enum.map(next.cues, & &1.phase) == [:restore, :pulse]
  end

  test "effects use the artwork of both forged components", %{initial: initial, battle: battle} do
    dagon = %Item{
      id: 1,
      code: "dagon",
      name: "Dagon",
      active: true,
      image: %{file_name: "dagon.png", updated_at: nil}
    }

    dagon5 = %Item{
      id: 2,
      code: "dagon5",
      name: "Dagon 5",
      active: true,
      image: %{file_name: "dagon5.png", updated_at: nil}
    }

    forged = Map.put(dagon5, :forged_epic, dagon)

    effects = [
      %{"resource" => "dagon5", "key" => "damage", "value" => 150, "priority" => 1},
      %{"resource" => "dagon", "key" => "damage", "value" => 75, "priority" => 2}
    ]

    for {played_item, active_items} <- [{forged, []}, {nil, [forged]}] do
      turn = %{initial | number: 1, item: played_item, defender: %{initial.defender | effects: effects}}
      next_turn = %{initial | attacker: %{initial.attacker | active_items: active_items}}

      scene = CombatScene.build(%{battle | turns: [turn]}, initial, next_turn, nil)
      [event] = scene.events
      assert Enum.map(event.itemCues, & &1.code) == if(played_item, do: ["dagon5", "dagon"], else: [])
      icons = Map.new(event.effects, &{&1.code, &1.image})

      assert icons == %{"dagon" => GameHelpers.image_url(dagon), "dagon5" => GameHelpers.image_url(dagon5)}
    end
  end

  test "overkill and zero energy stay in range, expired effects are omitted", %{initial: initial, battle: battle} do
    defender = %{
      initial.defender
      | current_hp: -30,
        debuffs: [
          %{"resource_code" => "shuriken_toss", "duration" => 1},
          %{"resource_code" => "decay", "duration" => 0}
        ],
        silenced: true
    }

    turn = %{initial | number: 1, defender: defender}
    scene = CombatScene.build(%{battle | turns: [turn]}, initial, initial, nil)
    right = Enum.find(scene.units, &(&1.side == "right"))
    assert right.hp == 0
    assert right.mp == 0
    assert right.maxMp == 0
    assert Enum.map(right.activeEffects, & &1.code) == ["shuriken_toss"]
    assert List.last(right.activeEffects).duration == 1
    assert List.last(right.activeEffects).tooltip =~ "1 turn remaining"
    assert hd(scene.events).flag == "Finishing blow"
    assert Jason.encode!(scene)
  end

  test "borrowed copies of the same hero are distinguished by their controlling players", %{
    initial: initial,
    battle: battle
  } do
    initial = %{initial | defender: %{initial.defender | hero_id: 1}}
    turn = %Turn{number: 1, attacker: initial.defender, defender: %{initial.attacker | current_hp: 0}}

    battle = %{
      battle
      | defender_id: 1,
        defender: hero(1),
        turns: [turn],
        finished: true,
        winner_id: 1,
        winner_player_id: 20,
        winner: hero(1)
    }

    scene = CombatScene.build(battle, initial, turn, %{id: 20})
    assert scene.winner == "right"
    assert hd(scene.events).actor == "right"
    assert Enum.map(scene.units, & &1.you) == [false, true]
    assert Enum.map(scene.units, & &1.hp) == [0, 800]
  end

  test "current stat totals expose positive and negative modifiers with the engine's percentages", %{
    initial: initial,
    battle: battle
  } do
    initial = %{
      initial
      | attacker: %{
          initial.attacker
          | atk: 150,
            base_atk: 100,
            power: 20,
            base_power: 5,
            armor: -10,
            base_armor: 15,
            total_buff: 0.3,
            pierce_buff: 0.1
        }
    }

    scene = CombatScene.build(battle, initial, initial, %{id: 10})
    stats = hd(scene.units).combatStats |> Map.new(&{&1.key, &1})
    assert stats["attack"].value == 150
    assert stats["attack"].modifier == 50
    assert stats["power"].modifier == 15
    assert stats["power"].tooltip =~ "Damage/Regen Buff: 20%"
    assert stats["armor"].value == -10
    assert stats["armor"].modifier == -25
    assert stats["armor"].tooltip =~ "Extra Damage Taken: 10%"
  end

  test "damage preserves overkill and tooltips escape names while keeping log effect colors", %{
    initial: initial,
    battle: battle
  } do
    turn = %{
      initial
      | number: 1,
        attacker: %{initial.attacker | name: "<b>Champion</b>"},
        defender: %{
          initial.defender
          | current_hp: -400,
            damage: 1200,
            effects: [%{"resource" => "dagon", "key" => "damage", "value" => 1200, "priority" => 1}]
        }
    }

    event = CombatScene.build(%{battle | turns: [turn]}, initial, initial, nil).events |> hd()
    assert event.damage == 1200
    refute event.tooltip =~ "<b>Champion</b>"
    assert event.tooltip =~ "&lt;b&gt;Champion&lt;/b&gt;"
    assert hd(event.effects).tooltip =~ "text-danger"
  end

  defp hero(id), do: %Hero{id: id, name: "Hero #{id}", avatar: %Avatar{name: "Avatar"}}

  test "ongoing effects merge durations into triggered icons without duplicating the primary skill" do
    event = %{code: "empower", effects: [%{code: "dagon", name: "Dagon", tooltip: "Dealt 75 damage"}]}

    active = [
      %{code: "empower", duration: 2, kind: "buff", tooltip: "2 turns remaining"},
      %{code: "dagon", duration: 1, kind: "debuff", tooltip: "1 turn remaining"},
      %{code: "shuriken_toss", duration: 3, kind: "debuff", tooltip: "3 turns remaining"}
    ]

    assert [dagon, shuriken] = CombatScene.display_effects(event, active)
    assert dagon.duration == 1
    assert dagon.tooltip =~ "Dealt 75 damage"
    assert dagon.tooltip =~ "1 turn remaining"
    assert shuriken.code == "shuriken_toss"
    assert shuriken.duration == 3
  end

  test "both saved loadouts use the normal active/passive order with the ultimate last", %{
    initial: initial,
    battle: battle
  } do
    skills = [
      %Moba.Game.Schema.Skill{id: 1, code: "ultimate", name: "Ultimate", ultimate: true},
      %Moba.Game.Schema.Skill{id: 2, code: "zeta", name: "Zeta"},
      %Moba.Game.Schema.Skill{id: 3, code: "passive", name: "Passive", passive: true},
      %Moba.Game.Schema.Skill{id: 4, code: "alpha", name: "Alpha"}
    ]

    snapshot = %{"skills" => Enum.map(skills, &Ecto.embedded_dump(&1, :json)), "items" => []}
    battle = %{battle | loadouts: %{"1" => snapshot, "2" => snapshot}}
    scene = CombatScene.build(battle, initial, initial, nil)

    for unit <- scene.units do
      assert Enum.map(unit.build.skills, & &1.name) == ["Alpha", "Zeta", "Passive", "Ultimate"]
      assert Enum.map(unit.build.skills, & &1.code) == ["alpha", "zeta", "passive", "ultimate"]
    end
  end

  test "build cooldowns follow both heroes through saved actions, reductions and resets", %{
    initial: initial,
    battle: battle
  } do
    initial = %{
      initial
      | attacker: %{initial.attacker | cooldowns: %{"omnislash" => 2, "dagon" => 0}},
        defender: %{initial.defender | cooldowns: %{"laguna_blade" => 1}}
    }

    first = %{
      initial
      | number: 1,
        attacker: %{initial.attacker | cooldowns: %{"omnislash" => 1, "dagon" => -1}}
    }

    second = %Turn{
      number: 2,
      attacker: %{first.defender | cooldowns: %{}},
      defender: first.attacker
    }

    scene = CombatScene.build(%{battle | turns: [first, second]}, initial, second, nil)
    [attack, reply] = scene.events
    assert attack.before["left"].cooldowns == %{"omnislash" => 3, "dagon" => 1}
    assert attack.after["left"].cooldowns == %{"omnislash" => 2, "dagon" => 0}
    assert attack.after["right"].cooldowns == %{"laguna_blade" => 2}
    assert reply.before["right"].cooldowns == %{"laguna_blade" => 2}
    assert reply.after["right"].cooldowns == %{}
    assert Enum.find(scene.units, &(&1.side == "left")).cooldowns == attack.after["left"].cooldowns
    assert Enum.find(scene.units, &(&1.side == "right")).cooldowns == %{}
  end

  test "charging and invulnerability use their actual skill artwork without generic status icons", %{
    initial: initial,
    battle: battle
  } do
    echo = %Moba.Game.Schema.Skill{
      id: 91,
      name: "Echo Stomp",
      code: "echo_stomp",
      image: %{file_name: "echo_stomp.png", updated_at: nil}
    }

    borrowed = %Moba.Game.Schema.Skill{
      id: 92,
      name: "Borrowed Time",
      code: "borrowed_time",
      image: %{file_name: "borrowed_time.png", updated_at: nil},
      ultimate: true
    }

    initial = %{
      initial
      | attacker: %{initial.attacker | active_skills: [echo]},
        defender: %{initial.defender | passive_skills: [borrowed]}
    }

    turn = %{
      initial
      | number: 1,
        skill: echo,
        attacker: %{
          initial.attacker
          | charging: true,
            double_skill_code: "echo_stomp",
            effects: [%{"resource" => "echo_stomp", "key" => "charging", "value" => true, "priority" => 1}]
        },
        defender: %{
          initial.defender
          | invulnerable: true,
            defender_buffs: [%{"resource_code" => "borrowed_time", "duration" => 2}],
            effects: [%{"resource" => "borrowed_time", "key" => "invulnerable", "value" => true, "priority" => 1}]
        }
    }

    scene = CombatScene.build(%{battle | turns: [turn]}, initial, initial, nil)
    assert hd(scene.events).flag == "Charging"
    [left, right] = scene.units
    assert right.barrier == "all"
    refute left.barrier
    assert [%{code: "echo_stomp", image: image, tooltip: text}] = left.activeEffects
    assert image =~ "echo_stomp.png"
    assert text =~ "charging"
    assert [%{code: "borrowed_time", duration: 2, image: borrowed_image, tooltip: borrowed_text}] = right.activeEffects
    assert borrowed_image =~ "borrowed_time.png"
    assert borrowed_text =~ "invulnerable"
    refute Enum.any?(left.activeEffects ++ right.activeEffects, &(&1.code in ["charging", "invulnerable"]))
  end

  test "replaying the opening cast does not show its results before contact", %{battle: battle, initial: initial} do
    first = %{
      initial
      | number: 1,
        attacker: %{
          initial.attacker
          | starting_mp: 135,
            cooldowns: %{"dagon" => 1},
            future_cooldowns: %{"walrus_punch" => 2},
            power: 45,
            base_power: 30
        },
        defender: %{initial.defender | starting_hp: 935, stunned: true}
    }

    battle = %{battle | turns: [first]}
    opening = MobaWeb.V2.BattleLive.initial_turn(battle)
    [hit] = CombatScene.build(battle, opening, first, nil).events

    assert hit.before["left"].mp == 135
    assert hit.before["right"].hp == 935
    assert hit.before["left"].cooldowns == %{}
    refute hit.before["right"].statuses.stunned
    assert Enum.find(hit.before["left"].combatStats, &(&1.key == "power")).value == 30
    assert hit.after["left"].cooldowns == %{"dagon" => 2, "walrus_punch" => 2}
    assert hit.after["right"].statuses.stunned
    assert Enum.find(hit.after["left"].combatStats, &(&1.key == "power")).value == 45
  end

  test "stun, silence and disarm visuals follow saved flags even without a source icon", %{
    initial: initial,
    battle: battle
  } do
    first = %{
      initial
      | number: 1,
        attacker: %{initial.attacker | stunned: true, disarmed: true},
        defender: %{initial.defender | silenced: true}
    }

    second = %Turn{
      number: 2,
      attacker: %{first.defender | silenced: false},
      defender: %{first.attacker | stunned: false, disarmed: false}
    }

    scene = CombatScene.build(%{battle | turns: [first, second]}, initial, second, nil)
    [applied, expired] = scene.events
    assert applied.before["left"].statuses == %{stunned: false, silenced: false, disarmed: false}
    assert applied.after["left"].statuses == %{stunned: true, silenced: false, disarmed: true}
    assert applied.after["right"].statuses == %{stunned: false, silenced: true, disarmed: false}
    assert expired.before["left"].statuses.disarmed
    assert expired.before["left"].statuses.stunned
    assert expired.before["right"].statuses.silenced
    refute expired.after["left"].statuses.disarmed
    refute expired.after["left"].statuses.stunned
    refute expired.after["right"].statuses.silenced
    assert Enum.all?(scene.units, &(&1.statuses == %{stunned: false, silenced: false, disarmed: false}))
  end
end
