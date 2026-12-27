defmodule MobaWeb.V2.Components.HeroBarComponents do
  use Phoenix.Component

  import MobaWeb.CoreComponents, only: [icon: 1]
  import MobaWeb.V2.Components.GameComponents, only: [hero_stat_group: 1, forged_inset: 1]

  alias Moba.Game
  alias MobaWeb.V2.Components.GameHelpers, as: GH
  alias MobaWeb.V2.ShopComponent
  alias MobaWeb.V2.Components.TooltipComponents, as: TT

  embed_templates "hero_bar_components/*"

  attr :current_hero, :map, required: true
  attr :display_name, :string, default: nil
  attr :editing, :boolean, required: true
  attr :show_build, :boolean, required: true
  attr :show_shop, :boolean, required: true
  attr :training, :boolean, default: false
  attr :preview, :boolean, default: false
  attr :event_target, :any, default: nil
  attr :reorderable, :boolean, default: false
  attr :forge_enabled, :boolean, default: false
  attr :id_prefix, :string, default: ""
  attr :hero_id, :integer, default: nil
  attr :team_roster, :boolean, default: false
  attr :max_level, :boolean, default: false
  attr :resource_tooltip, :string, default: nil
  slot :resources
  slot :skill_guidance
  slot :shop_actions
  slot :mobile_shop_actions
  slot :roster
  slot :identity

  def hero_bar(assigns) do
    assigns |> assign(:orders_form, to_form(%{}, as: :orders)) |> hero_bar_template()
  end

  defp hero_portrait(hero, true), do: GH.training_portrait_url(hero.avatar)
  defp hero_portrait(hero, false), do: GH.image_url(hero.avatar)

  defp hero_artwork(hero, training) do
    url = if training, do: GH.training_background_url(hero), else: GH.background_url(hero)
    "<img src='#{url}' style='max-width:500px'/>"
  end

  def open_shop_item(socket, hero, code, id_prefix \\ "") do
    if hero && Enum.any?(hero.items, &(&1.code == code)) do
      Phoenix.LiveView.send_update(ShopComponent, id: GH.dom_id(id_prefix, "shop"), inspect_inventory: code)
      assign(socket, show_shop: true)
    else
      socket
    end
  end

  attr :current_hero, :map, required: true

  def hero_bar_stats(assigns) do
    ~H"""
    <.hero_stat_group hero={@current_hero} tooltip_mode="detailed" variant="hero_bar" />
    """
  end

  attr :hero, :map, required: true
  attr :compact, :boolean, default: false
  attr :max_level, :boolean, default: false

  def hud_experience(assigns) do
    percentage = if assigns.max_level, do: 100, else: assigns.hero |> xp_percentage() |> max(0) |> min(100)
    assigns = assign(assigns, :percentage, percentage)

    ~H"""
    <div
      class={["hud-experience", @compact && "hud-experience-compact", @max_level && "hud-experience-max"]}
      role="progressbar"
      aria-label={"Level #{@hero.level} experience"}
      aria-valuemin="0"
      aria-valuemax={if @max_level, do: 100, else: xp_to_next_level(@hero)}
      aria-valuenow={if @max_level, do: 100, else: @hero.experience}
      aria-valuetext={if @max_level, do: "Maximum level"}
      title={if @max_level, do: "Maximum level", else: "Experience: #{@hero.experience}/#{xp_to_next_level(@hero)}"}
    >
      <div class="hud-experience-fill" style={"width:#{@percentage}%"} aria-hidden="true"></div>
      <span class="hud-level">Level <strong>{@hero.level}</strong></span>
      <span :if={@max_level || !@compact} class="hud-experience-value">
        {if @max_level, do: "MAX", else: "#{@hero.experience} / #{xp_to_next_level(@hero)} XP"}
      </span>
    </div>
    """
  end

  def target_attrs(target, hero_id \\ nil) do
    %{}
    |> then(fn attrs -> if target, do: Map.put(attrs, :"phx-target", target), else: attrs end)
    |> then(fn attrs -> if hero_id, do: Map.put(attrs, :"phx-value-hero_id", hero_id), else: attrs end)
  end

  def edit_orders_label(%{finished_at: finished_at}) when is_nil(finished_at) do
    "Click to edit the skill and item orders that will be preselected so you don't have to manually select them in every battle."
  end

  def edit_orders_label(_) do
    "Click to edit the skill and item orders that will be used when defending against other players in the Arena."
  end

  def sorted_items(hero), do: Game.inventory_items(hero)
  def sorted_skills(%{skills: skills}), do: Enum.sort_by(skills, &{&1.ultimate, &1.passive, &1.name})
  def can_level_skill?(hero, skill), do: Game.can_level_skill?(hero, skill)
  def max_skill_level(skill), do: Game.max_skill_level(skill)
  def xp_percentage(hero), do: hero.experience * 100 / xp_to_next_level(hero)
  def xp_to_next_level(hero), do: Game.xp_to_next_hero_level(hero.level + 1)

  def next_skill_description(skill) do
    next = Game.get_current_skill!(skill.code, skill.level + 1)

    TT.skill_upgrade_tooltip(skill, next)
  end
end
