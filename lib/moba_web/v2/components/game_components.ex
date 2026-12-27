defmodule MobaWeb.V2.Components.GameComponents do
  @moduledoc """
  Game-specific function components for BrowserMOBA v2.

  Displays heroes, skills, items, and other game entities.
  """
  use Phoenix.Component

  import MobaWeb.CoreComponents, only: [icon: 1]

  alias MobaWeb.V2.Components.GameHelpers, as: GH
  alias MobaWeb.V2.Components.StatTooltip
  alias MobaWeb.V2.Components.TooltipComponents, as: TT

  @skin_art Path.expand("../../../../assets/static/images/faultline/skins", __DIR__)
  @external_resource @skin_art
  @painted_skins @skin_art |> Path.join("*.webp") |> Path.wildcard() |> Enum.map(&Path.basename(&1, ".webp"))

  # Cosmetics only belong on the completed hero. A replay still shows the
  # hero who trained, even if the owner has since changed their skin.
  defp painting(%{skin_id: id, skin: %{code: code}}, "victory") when not is_nil(id) and code in @painted_skins,
    do: "skins/" <> code

  defp painting(%{skin_id: id}, "victory") when not is_nil(id), do: nil
  defp painting(hero, _mode), do: hero.avatar.code

  attr :id, :string, required: true
  attr :heroes, :list, required: true
  attr :mode, :string, required: true
  attr :selected, :integer, default: 0

  def formation(assigns) do
    units =
      Enum.map(assigns.heroes, fn hero ->
        %{
          code: painting(hero, assigns.mode),
          dead: hero.pve_state == "dead"
        }
      end)

    assigns = assign(assigns, :units, units)

    ~H"""
    <div
      id={@id}
      class="formation"
      phx-hook="Formation"
      phx-update="ignore"
      data-mode={@mode}
      data-units={Jason.encode!(@units)}
      data-selected={@selected}
      aria-hidden="true"
    >
    </div>
    """
  end

  attr :id, :string, required: true
  attr :heroes, :list, required: true
  attr :selected, :integer, default: 0

  def training_camp(assigns) do
    assigns = assign(assigns, :hero, Enum.fetch!(assigns.heroes, assigns.selected))

    ~H"""
    <div class="training-camp" style={"--camp-portrait: url(#{GH.training_background_url(@hero)})"}>
      <.formation id={@id} mode="camp" heroes={@heroes} selected={@selected} />
      <div class="camp-caption">
        <span>{String.capitalize(@hero.avatar.role)} · Level {@hero.level}</span>
        <strong>{@hero.avatar.name}</strong>
      </div>
    </div>
    """
  end

  attr :id, :string, required: true
  attr :class, :string, default: nil
  attr :avatar, :map, required: true
  attr :avatars, :list, required: true
  slot :inner_block, required: true

  def avatar_showcase(assigns) do
    ~H"""
    <div class={["avatar-showcase-stage", @class]} id={@id} style={"--avatar-art: url(#{GH.background_url(@avatar)})"}>
      <div class="avatar-showcase-identity">
        <p class="avatar-showcase-role">
          <img src={"/images/#{@avatar.role}_icon.png"} alt="" /> {role(@avatar)}
        </p>
        <h2>{@avatar.name}</h2>
        <p>{@avatar.description}</p>
      </div>
      <div class="avatar-showcase-readout">
        <div
          :if={@avatar.ultimate}
          class="avatar-showcase-ultimate"
          tabindex="0"
          data-toggle="tooltip"
          title={TT.skill_tooltip(@avatar.ultimate)}
        >
          <img src={GH.image_url(@avatar.ultimate)} alt="" />
          <div><small>Ultimate</small><strong>{@avatar.ultimate.name}</strong></div>
        </div>
        <div class="avatar-showcase-attributes" aria-label={role_description(@avatar)}>
          <div
            :for={
              {stat, label, icon} <- [
                {:offense, "Offense", "game-offense"},
                {:defense, "Defense", "game-defense"},
                {:magic, "Magic", "game-magic"},
                {:speed, "Speed", "game-speed"}
              ]
            }
            class="avatar-showcase-attribute"
            data-stat={stat}
          >
            <span><.icon name={icon} />{label}</span>
            <progress value={avatar_display_percentage(stat, @avatar, @avatars)} max="100" aria-label={label}></progress>
          </div>
        </div>
        {render_slot(@inner_block)}
      </div>
    </div>
    """
  end

  defp role(%{role: role}) when not is_nil(role), do: String.capitalize(role)
  defp role(_), do: ""

  defp role_description(%{role: role}) do
    case role do
      "tank" -> "High defense for sustained damage absorption."
      "bruiser" -> "Tankier than most, good offense."
      "nuker" -> "Obliterate opponents with constant spellcasting."
      "carry" -> "Swift destruction."
      "support" -> "Tactical spellcasting for elegant victories."
      _ -> ""
    end
  end

  defp avatar_display_percentage(stat, avatar, avatars) do
    field = %{offense: :display_offense, defense: :display_defense, magic: :display_magic, speed: :display_speed}[stat]
    value = Map.fetch!(avatar, field)
    maximum = Enum.reduce(avatars, value, fn entry, max_value -> max(max_value, Map.fetch!(entry, field)) end)
    if maximum > 0, do: value * 100 / maximum, else: 0
  end

  attr :id, :string, required: true

  def catalog_discord_link(assigns) do
    ~H"""
    <a
      id={@id}
      href="https://discord.gg/QNwEdPS"
      target="_blank"
      rel="noopener noreferrer"
      class="catalog-discord"
    >
      <.icon name="game-discord" class="" />
      <span>Join our Discord</span>
      <span aria-hidden="true">↗</span>
    </a>
    """
  end

  attr :id, :string, required: true
  attr :title, :string, required: true
  attr :description, :string, default: nil
  attr :tone, :string, default: "neutral", values: ~w(neutral active)
  slot :inner_block
  slot :actions

  def hud_notice(assigns) do
    ~H"""
    <section id={@id} class="hud-notice" data-tone={@tone} aria-labelledby={"#{@id}-title"}>
      <h3 id={"#{@id}-title"}>{@title}</h3>
      {render_slot(@inner_block)}
      <p :if={@description}>{@description}</p>
      <div :if={@actions != []} class="hud-notice-actions">{render_slot(@actions)}</div>
    </section>
    """
  end

  # -------------------------------------------------------------------
  # Skill Icon
  # -------------------------------------------------------------------

  @doc """
  Renders a skill icon with optional level badge and tooltip.

  ## Examples

      <.skill_icon skill={skill} size="md" show_level />
  """
  attr :skill, :map, required: true
  attr :size, :string, default: "md"
  attr :show_level, :boolean, default: false
  attr :class, :string, default: nil

  def skill_icon(assigns) do
    ~H"""
    <div
      class={[
        "relative rounded-full overflow-hidden flex-shrink-0",
        if(@skill.passive, do: "skill-passive-border", else: "ring-1 ring-white/20"),
        skill_icon_size(@size),
        @class
      ]}
      title={@skill.name}
    >
      <img src={GH.image_url(@skill)} alt={@skill.name} class="w-full h-full object-cover" loading="lazy" />
      <span
        :if={@show_level && @skill.level}
        class="absolute -bottom-px -right-px bg-surface text-[9px] text-gold font-bold w-3.5 h-3.5 flex items-center justify-center rounded-full border border-surface-border"
      >
        {@skill.level}
      </span>
    </div>
    """
  end

  # -------------------------------------------------------------------
  # Item Slot
  # -------------------------------------------------------------------

  @doc """
  Renders an item icon with rarity-colored border and tooltip.

  ## Examples

      <.item_slot item={item} size="sm" />
  """
  attr :item, :map, required: true
  attr :size, :string, default: "md"
  attr :class, :string, default: nil

  def item_slot(assigns) do
    ~H"""
    <div
      class={[
        "relative overflow-hidden flex-shrink-0",
        "rounded border",
        item_rarity_border(@item.rarity),
        item_slot_size(@size),
        if(!@item.active, do: "opacity-70"),
        @class
      ]}
      title={@item.name}
    >
      <img src={GH.image_url(@item)} alt={@item.name} class="w-full h-full object-cover" loading="lazy" />
    </div>
    """
  end

  @doc """
  Renders a skill image using the current Bootstrap tooltip/icon markup.
  """
  attr :skill, :map, required: true
  attr :class, :string, default: "skill-img img-border-sm tooltip-mobile"
  attr :title, :string, default: nil
  attr :id, :string, default: nil
  attr :style, :string, default: nil
  attr :tabindex, :integer, default: nil

  def skill_image(assigns) do
    ~H"""
    <img
      src={GH.image_url(@skill)}
      class={[@class, @skill.passive && "passive"]}
      data-toggle="tooltip"
      title={@title || TT.skill_tooltip(@skill)}
      id={@id}
      style={@style}
      tabindex={@tabindex}
      alt={@skill.name}
    />
    """
  end

  @doc """
  Renders a hero skill strip using the current Bootstrap card footer markup.
  """
  attr :skills, :list, required: true
  attr :container_class, :string, default: "skills-container d-flex justify-content-between"
  attr :image_class, :string, default: "skill-img img-border-sm tooltip-mobile"
  attr :id_prefix, :string, default: nil
  attr :id_suffix, :any, default: nil
  attr :tooltip_fun, :any, default: nil
  attr :tabindex, :integer, default: nil

  def hero_skill_strip(assigns) do
    ~H"""
    <div class={@container_class}>
      <.skill_image
        :for={skill <- @skills}
        skill={skill}
        class={@image_class}
        tabindex={@tabindex}
        title={tooltip_for(@tooltip_fun, skill, &TT.skill_tooltip/1)}
        id={dom_id(@id_prefix, skill.id, @id_suffix)}
      />
    </div>
    """
  end

  @doc """
  Renders a hero item strip using the current Bootstrap card footer markup.
  """
  attr :items, :list, required: true
  attr :container_class, :string, default: "items-container row no-gutters"
  attr :image_class, :string, default: "item-img img-border-xs tooltip-mobile"
  attr :item_container_class, :string, default: "item-container col-4"
  attr :id_prefix, :string, default: nil
  attr :id_suffix, :any, default: nil
  attr :tooltip_fun, :any, default: nil
  attr :tabindex, :integer, default: nil

  def hero_item_strip(assigns) do
    ~H"""
    <div class={@container_class}>
      <div :for={item <- @items} class={[@item_container_class, Map.has_key?(item, :forged_epic) && "forged-item-slot"]}>
        <img
          src={GH.image_url(item)}
          class={[@image_class, !Moba.Game.Items.slot_active?(item) && "passive"]}
          data-toggle="tooltip"
          tabindex={@tabindex}
          title={tooltip_for(@tooltip_fun, item, &TT.item_tooltip/1)}
          id={dom_id(@id_prefix, item.id, @id_suffix)}
          alt={GH.item_display_name(item)}
        />
        <.forged_inset item={item} />
      </div>
    </div>
    """
  end

  attr :item, :map, required: true

  def forged_inset(assigns) do
    ~H"""
    <span :if={epic = Map.get(@item, :forged_epic)} class="forged-item-inset" aria-hidden="true">
      <img src={GH.image_url(epic)} alt="" draggable="false" />
    </span>
    """
  end

  attr :hero, :map, required: true
  attr :name, :string, required: true
  attr :name_id, :string, default: nil
  attr :stats_id, :string, default: nil
  attr :build_id, :string, default: nil
  attr :skill_id_prefix, :string, default: "skill"
  attr :item_id_prefix, :string, default: "item"
  attr :actions_label, :string, default: "Hero actions"
  slot :actions

  def hero_detail_portrait(assigns) do
    assigns = assign(assigns, :painting, assigns.hero.finished_at && painting(assigns.hero, "victory"))

    ~H"""
    <div class="hero-detail-portrait">
      <img
        class="hero-detail-art"
        src={if @hero.finished_at && @hero.skin_id, do: GH.background_url(@hero), else: GH.training_background_url(@hero)}
        alt={@hero.avatar.name}
      />
      <.formation
        :if={@painting}
        id={"laurels-#{@hero.id}"}
        mode="victory"
        heroes={[@hero]}
      />
      <header class="hero-detail-identity">
        <div>
          <h2 id={@name_id}>{@name}</h2>
          <span class="hero-detail-avatar-name">{@hero.avatar.name}</span>
        </div>
        <div class="hero-detail-level"><span>Level</span><strong>{@hero.level}</strong></div>
      </header>
      <div class="hero-detail-readout">
        <div
          :if={@painting}
          id={"hero-poses-#{@hero.id}"}
          class="hero-poses"
          role="group"
          aria-label={"#{@hero.avatar.name} illustrations"}
          phx-update="ignore"
        >
          <button
            :for={{label, index} <- Enum.with_index(["Guard", "Strike", "Impact", "Close-up"])}
            type="button"
            id={"hero-pose-#{@hero.id}-#{index}"}
            aria-controls={"laurels-#{@hero.id}"}
            aria-pressed={to_string(index == 0)}
            aria-label={label}
            title={label}
            data-pose={index}
          >
            <span></span>
          </button>
        </div>
        <div id={@stats_id} class="hero-detail-stats"><.hero_stat_group hero={@hero} /></div>
        <div class="hero-detail-build" id={@build_id}>
          <.hero_skill_strip skills={@hero.skills} id_prefix={@skill_id_prefix} id_suffix={@hero.id} />
          <.hero_item_strip items={GH.sorted_item_slots(@hero)} id_prefix={@item_id_prefix} id_suffix={@hero.id} />
          <nav :if={@actions != []} class="hero-detail-build-actions" aria-label={@actions_label}>
            {render_slot(@actions)}
          </nav>
        </div>
      </div>
    </div>
    """
  end

  @doc """
  Renders a display-only hero stat with its tooltip.
  """
  attr :icon, :string, required: true
  attr :value, :any, required: true
  attr :variant, :string, default: "default"
  attr :title, :string, required: true
  attr :tone, :string, required: true
  attr :label, :string, default: nil

  def hero_stat_button(assigns) do
    ~H"""
    <span
      class={["game-stat", hero_stat_button_class(@variant, @tone)]}
      data-toggle="tooltip"
      title={@title}
      tabindex="0"
    >
      <i class={@icon} aria-hidden="true"></i> <span class="stat-value">{@value}</span>
      <small :if={@label} class="stat-label">{@label}</small>
    </span>
    """
  end

  @doc """
  Renders the standard six-stat hero readout.
  """
  attr :hero, :map, required: true
  attr :tooltip_mode, :string, default: "simple"
  attr :variant, :string, default: "default"

  def hero_stat_group(assigns) do
    ~H"""
    <div class={hero_stat_group_class(@variant)}>
      <.hero_stat_button
        variant={@variant}
        tone="danger"
        icon="ui-icon ui-heart mr-1"
        title={StatTooltip.title(@hero, :hp, @tooltip_mode)}
        value={@hero.total_hp + @hero.item_hp}
      />
      <.hero_stat_button
        variant={@variant}
        tone="info"
        icon="ui-icon ui-bolt"
        title={StatTooltip.title(@hero, :mp, @tooltip_mode)}
        value={@hero.total_mp + @hero.item_mp}
      />
      <.hero_stat_button
        variant={@variant}
        tone="success"
        icon="ui-icon ui-dagger"
        title={StatTooltip.title(@hero, :atk, @tooltip_mode)}
        value={@hero.atk + @hero.item_atk}
      />
      <.hero_stat_button
        variant={@variant}
        tone="pink"
        icon="ui-icon ui-vortex"
        title={StatTooltip.title(@hero, :power, @tooltip_mode)}
        value={@hero.power + @hero.item_power}
      />
      <.hero_stat_button
        variant={@variant}
        tone="warning"
        icon="ui-icon ui-shield"
        title={StatTooltip.title(@hero, :armor, @tooltip_mode)}
        value={@hero.armor + @hero.item_armor}
      />
      <.hero_stat_button
        variant={@variant}
        tone="orange"
        icon="ui-icon ui-runner"
        title={StatTooltip.title(@hero, :speed, @tooltip_mode)}
        value={@hero.speed + @hero.item_speed}
      />
    </div>
    """
  end

  @doc """
  Renders a battle stat row using explicit snapshot-aware values.
  """
  attr :hp, :any, required: true
  attr :mp, :any, required: true
  attr :atk, :any, required: true
  attr :power, :any, required: true
  attr :armor, :any, required: true
  attr :speed, :any, required: true
  attr :class, :string, default: "btn-group mt-1"

  def battle_hero_stat_group(assigns) do
    ~H"""
    <div class={@class}>
      <.hero_stat_button variant="default" tone="danger" icon="ui-icon ui-heart mr-1" title="Health" value={@hp} />
      <.hero_stat_button variant="default" tone="info" icon="ui-icon ui-bolt" title="Energy" value={@mp} />
      <.hero_stat_button variant="default" tone="success" icon="ui-icon ui-dagger" title="Attack" value={@atk} />
      <.hero_stat_button variant="default" tone="pink" icon="ui-icon ui-vortex" title="Power" value={@power} />
      <.hero_stat_button
        variant="default"
        tone="warning"
        icon="ui-icon ui-shield"
        title="Armor"
        value={@armor}
      />
      <.hero_stat_button
        variant="default"
        tone="orange"
        icon="ui-icon ui-runner"
        title="Speed"
        value={@speed}
      />
    </div>
    """
  end

  # -------------------------------------------------------------------
  # League Badge
  # -------------------------------------------------------------------

  @doc """
  Renders a league tier badge with image and name.
  """
  attr :tier, :integer, required: true
  attr :size, :string, default: "md"
  attr :show_name, :boolean, default: false
  attr :variant, :string, default: "modern"
  attr :class, :string, default: nil
  attr :img_class, :string, default: nil

  def league_badge(assigns) do
    ~H"""
    <%= if @variant == "legacy" do %>
      <img
        src={"/images/league/#{@tier}.png"}
        alt={GH.league_name(@tier)}
        class={["league-logo", @img_class]}
        loading="lazy"
      />
    <% else %>
      <div class={["inline-flex items-center gap-1", @class]} title={GH.league_name(@tier)}>
        <img
          src={"/images/league/#{@tier}.png"}
          alt={GH.league_name(@tier)}
          class={[league_badge_size(@size), @img_class]}
          loading="lazy"
        />
        <span :if={@show_name} class="text-xs text-faction-text-muted">{GH.league_name(@tier)}</span>
      </div>
    <% end %>
    """
  end

  attr :tier, :integer, required: true

  def promotion_crest(assigns) do
    ~H"""
    <div class="summit-sky" aria-hidden="true">
      <img src="/images/faultline/ascent.webp" alt="" />
      <i :for={n <- 1..12} style={"--leaf: #{n}"}></i>
    </div>
    <div class="summit-crest">
      <.award_wings />
      <img id="league-promoted-emblem" src={"/images/league/#{@tier}.png"} alt={Moba.leagues()[@tier]} />
    </div>
    """
  end

  def victory_crest(assigns) do
    ~H"""
    <div class="victory-crest" aria-hidden="true">
      <.award_wings />
      <.icon name="game-trophy" />
    </div>
    """
  end

  defp award_wings(assigns) do
    ~H"""
    <svg viewBox="0 0 640 220" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="summit-metal" x1="0" x2="0.2" y1="0" y2="1">
          <stop stop-color="#fffbe0" />
          <stop offset=".5" stop-color="currentColor" />
          <stop offset="1" stop-color="#fff3ce" />
        </linearGradient>
      </defs>
      <g stroke="currentColor">
        <circle cx="320" cy="110" r="103" stroke-width="1.4" stroke-dasharray="145 16.8" />
        <circle cx="320" cy="110" r="97" stroke-dasharray="1 7.46" stroke-width="6" />
      </g>
      <g :for={side <- [1, -1]} transform={"translate(320 110) scale(#{side} 1)"}>
        <g fill="url(#summit-metal)" stroke="#fff9e4" stroke-width="1.2">
          <path d="M72 -36 L169 -40 310 -84 255 -41 181 -20 89 -11 Z" />
          <path d="M94 -3 L181 -13 247 -32 211 -4 168 7 98 11 Z" />
          <path d="M97 19 L163 14 197 7 167 28 122 35 93 33 Z" />
          <path d="M90 40 L147 39 110 60 80 56 Z" />
          <path d="M79 63 L106 69 66 77 Z" />
        </g>
        <path d="M89 -25 L180 -28 254 -50 181 -22 Z M104 7 L177 -5 165 1 Z" fill="#28263e" opacity=".58" />
        <path d="M99 -48 L167 -49 239 -73 M116 65 L187 43 228 14" stroke="#fff2c4" stroke-width="2" />
        <path d="M242 -74 L253 -82 263 -80 252 -73 Z M236 8 L246 -6 247 3 236 13 Z" fill="#ffecb2" />
      </g>
    </svg>
    """
  end

  # -------------------------------------------------------------------
  # Private helpers
  # -------------------------------------------------------------------

  defp skill_icon_size("sm"), do: "w-6 h-6"
  defp skill_icon_size("md"), do: "w-8 h-8"
  defp skill_icon_size("lg"), do: "w-10 h-10"
  defp skill_icon_size(_), do: "w-8 h-8"

  defp item_slot_size("sm"), do: "w-6 h-6"
  defp item_slot_size("md"), do: "w-8 h-8"
  defp item_slot_size("lg"), do: "w-10 h-10"
  defp item_slot_size(_), do: "w-8 h-8"

  defp league_badge_size("sm"), do: "w-5 h-5"
  defp league_badge_size("md"), do: "w-8 h-8"
  defp league_badge_size("lg"), do: "w-12 h-12"
  defp league_badge_size(_), do: "w-8 h-8"

  defp item_rarity_border("legendary"), do: "border-rarity-legendary/60"
  defp item_rarity_border("epic"), do: "border-rarity-epic/60"
  defp item_rarity_border("rare"), do: "border-rarity-rare/60"
  defp item_rarity_border(_), do: "border-white/10"

  defp hero_stat_group_class("hero_bar"), do: "btn-group stats-group f-rpg"
  defp hero_stat_group_class(_), do: "btn-group hero-stats"

  defp hero_stat_button_class("hero_bar", tone) do
    "btn btn-icon btn-outline-dark #{tone_class(tone)} tooltip-mobile no-action"
  end

  defp hero_stat_button_class(_, "danger"), do: "btn btn-icon waves-effect btn-outline-dark text-danger"
  defp hero_stat_button_class(_, tone), do: "btn btn-icon waves-effect waves-light btn-outline-dark #{tone_class(tone)}"

  defp tone_class("danger"), do: "text-danger"
  defp tone_class("info"), do: "text-info"
  defp tone_class("success"), do: "text-success"
  defp tone_class("pink"), do: "text-pink"
  defp tone_class("warning"), do: "text-warning"
  defp tone_class("orange"), do: "text-orange"

  defp tooltip_for(nil, value, default_fun), do: default_fun.(value)
  defp tooltip_for(fun, value, _default_fun), do: fun.(value)

  defp dom_id(nil, _id, _suffix), do: nil
  defp dom_id(prefix, id, nil), do: "#{prefix}-#{id}"
  defp dom_id(prefix, id, suffix), do: "#{prefix}-#{id}-#{suffix}"
end
