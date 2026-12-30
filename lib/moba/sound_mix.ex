defmodule Moba.SoundMix do
  @moduledoc "Sound channels shipped with the game. Gains are relative to the original mix, in dB."
  alias Moba.Game.Query.SkillQuery
  alias Moba.Repo

  @folder Path.expand("../../assets/static/assets/faultline", __DIR__)
  @external_resource @folder
  @recordings @folder |> Path.join("*.mp3") |> Path.wildcard() |> Enum.map(&Path.basename(&1, ".mp3"))
  # Rupture plays the caster's weapon twice at different pitches.
  @channels MapSet.new(["rupture" | @recordings])
  @limits {-36, 12}
  @groups [
    {"impacts", "Battle impacts", "game-swords"},
    {"skills", "Skills", "game-magic"},
    {"ultimates", "Ultimates", "game-power"},
    {"passives", "Passives", "game-armor"},
    {"attacks", "Basic attacks", "game-swords"},
    {"states", "Combat states", "game-stun"},
    {"interface", "Interface", "game-battle-log"}
  ]
  @labels %{
    "impact_basic" => "Basic attack",
    "impact_skill" => "Skill",
    "impact_ultimate" => "Ultimate",
    "blade" => "Blade",
    "blunt" => "Blunt strike",
    "magic" => "Magic",
    "shot" => "Ranged shot",
    "brush" => "Hero switch",
    "gather" => "Skill selection",
    "page" => "Page turn",
    "stamp" => "Impact stamp",
    "invulnerable" => "Immune",
    "physically_invulnerable" => "Guarded",
    "inneffectable" => "Spell block",
    "null_armor" => "Pierced",
    "undisarmable" => "Steady grip"
  }

  def limits, do: @limits

  def valid?(changes) when is_map(changes) and map_size(changes) > 0 do
    {low, high} = @limits

    Enum.all?(changes, fn {code, db} ->
      MapSet.member?(@channels, code) and is_number(db) and db >= low and db <= high and round(db * 10) == db * 10
    end)
  end

  def valid?(_), do: false

  def sections do
    skills = SkillQuery.canon() |> SkillQuery.with_level(1) |> Repo.all() |> Map.new(&{&1.code, &1})

    grouped =
      for code <- @channels do
        skill = skills[code]
        name = (skill && skill.name) || @labels[code] || String.capitalize(String.replace(code, "_", " "))
        %{code: code, name: name, skill: skill, group: group(code, skill)}
      end
      |> Enum.group_by(& &1.group)

    for {id, label, icon} <- @groups, sounds = Map.get(grouped, id, []), sounds != [] do
      %{id: id, label: label, icon: icon, sounds: Enum.sort_by(sounds, & &1.name)}
    end
  end

  defp group("impact_" <> _, _), do: "impacts"
  defp group(code, _) when code in ~w(blade blunt magic shot), do: "attacks"
  defp group(code, _) when code in ~w(brush gather page stamp), do: "interface"
  defp group("rupture", _), do: "ultimates"
  defp group(_, %{ultimate: true}), do: "ultimates"
  defp group(_, %{passive: true}), do: "passives"
  defp group(_, nil), do: "states"
  defp group(_, _skill), do: "skills"
end
