defmodule MobaWeb.V2.Components.GameHelpers do
  @moduledoc """
  Game display helpers for v2 templates.

  Game display utilities for v2 HEEx templates:
  - No `content_tag`, no `raw/1`
  - Returns strings or structured data that components render
  """

  def dom_id("", id), do: id
  def dom_id(prefix, id), do: "#{prefix}-#{id}"

  def win_rate(%{matches: 0}), do: 0
  def win_rate(%{wins: wins, matches: matches}), do: round(wins * 100 / matches)

  def win_rate_summary(%{wins: wins, matches: matches}) do
    "Last #{Moba.Game.Matches.win_rate_window()} completed 3v3 matches. Wins: #{wins} / #{matches}."
  end

  def duel_mode_label(%{auto: true}), do: "Season duel"
  def duel_mode_label(_), do: "Live duel"

  def immortal_streak_debuff_percent(%{current_immortal_streak: streak}) when streak > 0,
    do: Float.round(streak * Moba.immortal_streak_multiplier() * 100, 1)

  def immortal_streak_debuff_percent(_), do: nil

  def immortal_streak_debuff_description do
    "If you have an active Immortal Streak, your heroes will receive a debuff that lowers their stats in 3v3 matches by #{Float.round(Moba.immortal_streak_multiplier() * 100, 1)}% per streak. The higher the streak, the higher the nerf and the harder it is to keep the streak."
  end

  def match_immortal_streak(player, battles) do
    Enum.find_value(battles, fn battle ->
      hero =
        Enum.find([battle.attacker, battle.defender], &(&1.player_id == player.id))

      snapshot = hero && battle.loadouts[to_string(hero.id)]
      snapshot && snapshot["immortal_streak"]
    end) || player.current_immortal_streak
  end

  def match_hero_loadout(hero, battles) do
    key = to_string(hero.id)

    case Enum.find_value(battles, & &1.loadouts[key]) do
      nil ->
        hero

      snapshot ->
        %{
          hero
          | skills: Enum.map(snapshot["skills"], &Ecto.embedded_load(Moba.Game.Schema.Skill, &1, :json)),
            items: Enum.map(snapshot["items"], &Ecto.embedded_load(Moba.Game.Schema.Item, &1, :json))
        }
        |> Map.put(:forged_pairs, snapshot["forged_items"] || %{})
    end
  end

  def match_hero_stats(hero, player, battles \\ []) do
    battler =
      Enum.find_value(battles, fn battle ->
        case List.first(battle.turns) do
          nil -> nil
          turn -> Enum.find([turn.attacker, turn.defender], &(&1.hero_id == hero.id && &1.player_id == player.id))
        end
      end)

    if battler do
      %{
        hp: battler.total_hp,
        mp: battler.total_mp,
        atk: battler.base_atk,
        power: battler.base_power,
        armor: battler.base_armor,
        speed: battler.speed
      }
    else
      # The engine applies Arrogance using the hero owner's streak, including
      # borrowed heroes. Preview the same combined base + item totals and rounding.
      streak = if hero.player, do: hero.player.current_immortal_streak, else: 0

      Map.new(hero_stats(hero), fn {key, total} ->
        {key, total - round(Moba.immortal_streak_multiplier() * streak * total)}
      end)
    end
  end

  def hero_stats(hero) do
    %{
      hp: hero.total_hp + hero.item_hp,
      mp: hero.total_mp + hero.item_mp,
      atk: hero.atk + hero.item_atk,
      power: hero.power + hero.item_power,
      armor: hero.armor + hero.item_armor,
      speed: hero.speed + hero.item_speed
    }
  end

  @league_names %{
    0 => "Bronze",
    1 => "Silver",
    2 => "Gold",
    3 => "Platinum",
    4 => "Diamond",
    5 => "Master",
    6 => "Grandmaster"
  }

  @pve_tier_names %{
    0 => "Initiate",
    1 => "Novice",
    2 => "Adept",
    3 => "Veteran",
    4 => "Expert",
    5 => "Master",
    6 => "Grandmaster",
    7 => "Invoker"
  }

  @role_names %{
    "tank" => "Tank",
    "bruiser" => "Bruiser",
    "carry" => "Carry",
    "nuker" => "Nuker",
    "support" => "Support"
  }

  # -------------------------------------------------------------------
  # Image URLs — reuse Waffle uploaders
  # -------------------------------------------------------------------

  def image_url(%{"code" => "basic_attack"}), do: "/images/basic_attack.png"
  def image_url(%{code: "basic_attack"}), do: "/images/basic_attack.png"
  def image_url(%{code: "disarmed"}), do: "/images/disarmed.png"
  def image_url(%{code: "invulnerable"}), do: "/images/invulnerable.png"
  def image_url(%{code: "evade"}), do: "/images/evade.png"
  def image_url(%{image: image} = resource), do: get_url(image, resource)
  def image_url(%{"image" => image} = resource), do: get_url(image, resource)
  def image_url(_), do: "/images/default_skill.png"

  # Keep training thumbnails and fallbacks consistent with the paintings.
  # Later cosmetic changes must not rewrite a run's historical appearance.
  @training_art Path.expand("../../../../assets/static/images/formation/art", __DIR__)
  @external_resource @training_art
  @training_codes @training_art |> Path.join("*.png") |> Path.wildcard() |> Enum.map(&Path.basename(&1, ".png"))

  def training_portrait_url(%{code: code}) when code in @training_codes, do: "/images/formation/art/#{code}.png"
  def training_portrait_url(avatar), do: image_url(avatar)

  def training_background_url(%{avatar: avatar}), do: training_background_url(avatar)
  def training_background_url(%{code: code}) when code in @training_codes, do: "/images/formation/art/#{code}.jpg"
  def training_background_url(avatar), do: background_url(avatar)

  def background_url(%{skin: %{background: background} = skin}), do: get_background_url(background, skin)
  def background_url(%{avatar: %{background: background} = avatar}), do: get_background_url(background, avatar)
  def background_url(%{background: background} = resource), do: get_background_url(background, resource)
  def background_url(%{"background" => background} = resource), do: get_background_url(background, resource)
  def background_url(_), do: "/images/default_background.jpg"

  # -------------------------------------------------------------------
  # Skill description — returns a map for tooltip rendering
  # -------------------------------------------------------------------

  @doc """
  Returns structured skill info for tooltip rendering.
  No HTML strings — components render the data.
  """
  def skill_info(%{code: "basic_attack"} = skill) do
    %{
      name: skill.name,
      level: nil,
      description: Moba.Game.SkillDescriptions.summary(skill),
      mp_cost: nil,
      cooldown: nil,
      passive: false,
      damage_type: "normal",
      effects: nil
    }
  end

  def skill_info(skill) do
    %{
      name: skill.name,
      level: skill.level,
      description: Moba.Game.SkillDescriptions.summary(skill),
      mp_cost: positive_or_nil(skill.mp_cost),
      cooldown: positive_or_nil(skill.cooldown),
      passive: skill.passive || false,
      damage_type: skill.damage_type,
      effects: Moba.Game.SkillDescriptions.plain_effects(skill)
    }
  end

  # -------------------------------------------------------------------
  # Item description — returns a map for tooltip rendering
  # -------------------------------------------------------------------

  @doc """
  Returns structured item info for tooltip rendering.
  """
  def item_info(item) do
    stats =
      [
        {:hp, item.base_hp},
        {:mp, item.base_mp},
        {:atk, item.base_atk},
        {:power, item.base_power},
        {:armor, item.base_armor},
        {:speed, item.base_speed}
      ]
      |> Enum.filter(fn {_key, val} -> val && val > 0 end)

    %{
      name: item.name,
      rarity: item.rarity,
      description: item.description,
      stats: stats,
      mp_cost: positive_or_nil(item.mp_cost),
      cooldown: positive_or_nil(item.cooldown),
      active: item.active,
      effects: resource_effects_text(item)
    }
  end

  # -------------------------------------------------------------------
  # Formatting helpers
  # -------------------------------------------------------------------

  def farming_amount_label(value) when is_integer(value) and value >= 1000, do: "#{div(value, 1000)}K"
  def farming_amount_label(value), do: "#{value}"

  def farming_per_turn_label(pve_tier) do
    start..endd = Moba.farm_per_turn(pve_tier)
    "#{start} - #{endd}"
  end

  def finished_time(%{finished_at: nil}), do: nil
  def finished_time(hero), do: Timex.diff(hero.finished_at, hero.inserted_at, :minutes)

  def minutes_label(minutes, true) when is_integer(minutes) and minutes > 99, do: "99+"
  def minutes_label(minutes, _preview), do: minutes

  def league_name(tier) when is_integer(tier), do: Map.get(@league_names, tier, "Unknown")
  def league_name(_), do: "Unknown"

  def pve_tier_name(tier) when is_integer(tier), do: Map.get(@pve_tier_names, tier, "Unknown")
  def pve_tier_name(_), do: "Unknown"

  def role_name(role) when is_binary(role), do: Map.get(@role_names, role, String.capitalize(role))
  def role_name(_), do: "Unknown"

  def total_farm(hero) do
    (hero.total_gold_farm || 0) + (hero.total_xp_farm || 0)
  end

  def rarity_color("normal"), do: "gray"
  def rarity_color("rare"), do: "blue"
  def rarity_color("epic"), do: "purple"
  def rarity_color("legendary"), do: "red"
  def rarity_color(_), do: "gray"

  def item_display_rarity(%{forged_epic: _}), do: "forged-legendary"
  def item_display_rarity(item), do: item.rarity

  def item_rarity_name(%{forged_epic: _}), do: "Forged Legendary"
  def item_rarity_name(item), do: String.capitalize(item.rarity || "")

  def item_display_name(%{forged_epic: epic} = item), do: "Forged #{item.name} + #{epic.name}"
  def item_display_name(item), do: item.name

  def sorted_item_slots(%{items: items} = hero) when is_list(items) do
    hero |> Moba.Game.Items.item_slots() |> Moba.Game.sort_items()
  end

  def sorted_item_slots(_hero), do: []

  def damage_type_label("normal"), do: "Normal"
  def damage_type_label("magic"), do: "Magic"
  def damage_type_label("pure"), do: "Pure"
  def damage_type_label(_), do: nil

  def damage_type_color("normal"), do: "green"
  def damage_type_color("magic"), do: "purple"
  def damage_type_color("pure"), do: "red"
  def damage_type_color(_), do: "gray"

  # -------------------------------------------------------------------
  # Resource effects — plain text with bracket tags for styling
  # -------------------------------------------------------------------

  @doc """
  Processes the effects string, replacing placeholders with actual values.
  Returns a plain string with bracket tags like [armor]...[/armor].
  Components can parse these tags for colored rendering.
  """
  def resource_effects_text(resource) do
    (resource.effects || "")
    |> String.replace("[base_damage]", "#{Map.get(resource, :base_damage, 0)}")
    |> String.replace("[hp_multiplier]", multiplier_text(resource, :hp_multiplier))
    |> String.replace("[other_hp_multiplier]", multiplier_text(resource, :other_hp_multiplier))
    |> String.replace("[hp_regen_multiplier]", multiplier_text(resource, :hp_regen_multiplier))
    |> String.replace("[atk_multiplier]", multiplier_text(resource, :atk_multiplier))
    |> String.replace("[other_atk_multiplier]", multiplier_text(resource, :other_atk_multiplier))
    |> String.replace("[mp_multiplier]", multiplier_text(resource, :mp_multiplier))
    |> String.replace("[other_mp_multiplier]", multiplier_text(resource, :other_mp_multiplier))
    |> String.replace("[mp_regen_multiplier]", multiplier_text(resource, :mp_regen_multiplier))
    |> String.replace("[extra_multiplier]", multiplier_text(resource, :extra_multiplier))
    |> String.replace("[base_amount]", "#{Map.get(resource, :base_amount, 0)}")
    |> String.replace("[armor_amount]", "#{Map.get(resource, :armor_amount, 0)}")
    |> String.replace("[power_amount]", "#{Map.get(resource, :power_amount, 0)}")
    |> String.replace("[extra_amount]", "#{Map.get(resource, :extra_amount, 0)}")
    |> String.replace("[roll_number]", "#{Map.get(resource, :roll_number, 0)}")
    |> String.replace("[mp_cost]", "#{Map.get(resource, :mp_cost, 0)}")
  end

  @doc """
  Strips bracket tags from effects text, returning plain text.
  """
  def plain_effects_text(text) when is_binary(text) do
    text
    |> String.replace(~r/\[(?:armor|damage|power|hp|mp|status|speed)\]/, "")
    |> String.replace(~r/\[\/(?:armor|damage|power|hp|mp|status|speed)\]/, "")
    |> String.replace(~r/\n/, " ")
    |> String.trim()
  end

  def plain_effects_text(_), do: ""

  defp positive_or_nil(nil), do: nil
  defp positive_or_nil(val) when val > 0, do: val
  defp positive_or_nil(_), do: nil

  defp multiplier_text(resource, key) do
    case Map.get(resource, key) do
      nil -> ""
      val -> "#{round(val * 100)}"
    end
  end

  # Image field needs to be converted to a map of atoms due to serialization
  defp get_url(image, resource) do
    image =
      if image && Map.get(image, "file_name") do
        for {key, val} <- image, into: %{}, do: {String.to_atom(key), val}
      else
        image
      end

    Moba.Image.url({image, resource}, :original)
  end

  defp get_background_url(background, resource) do
    background =
      if background && Map.get(background, "file_name") do
        for {key, val} <- background, into: %{}, do: {String.to_atom(key), val}
      else
        background
      end

    Moba.Background.url({background, resource}, :original)
  end
end
