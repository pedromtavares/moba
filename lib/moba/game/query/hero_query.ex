defmodule Moba.Game.Query.HeroQuery do
  @moduledoc """
  Query functions for retrieving Heroes
  """

  alias Moba.Game
  alias Game.Schema.{Hero, Avatar}
  alias Game.Query.SkillQuery

  import Ecto.Query

  @platinum_league_tier Moba.platinum_league_tier()
  @master_league_tier Moba.master_league_tier()
  @max_league_tier Moba.max_league_tier()
  @max_total_farm Moba.max_total_farm()
  @current_ranking_date Moba.current_ranking_date()
  @base_hero_count Moba.base_hero_count()

  def load(queryable \\ Hero) do
    queryable
    |> preload([
      :items,
      :avatar,
      :skin,
      forged_components: :forged_into,
      player: :user,
      skills: ^SkillQuery.ordered()
    ])
  end

  def load_avatar(queryable \\ Hero) do
    preload(queryable, [:avatar, :skin])
  end

  def trained(player_id, ids, limit, sort \\ :pvp) do
    base = with_player(load(), player_id) |> unarchived() |> finished() |> exclude_ids(ids)

    base =
      case sort do
        :farm -> base |> order_by_training_result() |> order_by([hero], asc: hero.id)
        :pvp -> order_by_pvp(base)
      end

    from(hero in base,
      limit: ^limit,
      where: hero.league_tier >= @platinum_league_tier
    )
  end

  def pve_targets(difficulty, farm_range, exclude_list, codes, limit) do
    bots()
    |> by_difficulty(difficulty)
    |> by_total_xp_farm(farm_range)
    |> by_codes(codes)
    |> exclude_ids(exclude_list)
    |> limit_by(limit)
    |> unarchived()
    |> random()
  end

  def league_defender(attacker_id, base_level, difficulty) do
    bots()
    |> by_level(base_level..base_level)
    |> by_difficulty(difficulty)
    |> exclude_ids([attacker_id])
    |> random()
    |> unarchived()
    |> limit_by(1)
  end

  def latest(player_id, limit \\ @base_hero_count) do
    base = load() |> with_player(player_id) |> unarchived()

    from(hero in base, limit: ^limit, order_by: [desc: [hero.inserted_at]])
  end

  def solo(query \\ Hero), do: from(h in query, where: is_nil(h.training_team_id))

  def finished(query) do
    from(hero in query, where: not is_nil(hero.finished_at))
  end

  def unfinished(query) do
    from(hero in query, where: is_nil(hero.finished_at))
  end

  def non_bots(query \\ Hero) do
    from hero in query, where: is_nil(hero.bot_difficulty)
  end

  def bots(query \\ Hero) do
    from hero in query, where: not is_nil(hero.bot_difficulty)
  end

  def pvp_bots(difficulty, league_tier) do
    bots()
    |> by_difficulty(difficulty)
    |> with_league_tier(league_tier)
    |> by_level(15..26)
    |> random()
    |> unarchived()
    |> load()
  end

  def masters(query \\ Hero) do
    from hero in query, where: hero.league_tier == @master_league_tier
  end

  def grandmasters(query \\ Hero) do
    from hero in query, where: hero.league_tier == @max_league_tier
  end

  def undefeated(query \\ Hero) do
    max_farm = div(@max_total_farm, 2)
    from hero in query, where: hero.total_gold_farm == ^max_farm, where: hero.total_xp_farm == ^max_farm
  end

  def by_difficulty(query, difficulty) do
    from hero in query,
      where: hero.bot_difficulty == ^difficulty
  end

  def by_level(query, first..last) do
    from hero in query,
      where: hero.level >= ^first,
      where: hero.level <= ^last
  end

  def by_total_xp_farm(query, first..last) do
    from hero in query,
      where: hero.total_xp_farm >= ^first,
      where: hero.total_xp_farm <= ^last
  end

  def with_player(query, player_id) do
    from hero in query,
      where: hero.player_id == ^player_id
  end

  def with_league_tier(query, league_tier) do
    from hero in query,
      where: hero.league_tier == ^league_tier
  end

  def with_max_league_tier(query) do
    from hero in query,
      where: hero.league_tier == ^Moba.max_league_tier()
  end

  def by_codes(query, codes) do
    from hero in query,
      join: avatar in Avatar,
      on: hero.avatar_id == avatar.id,
      where: is_nil(avatar.level_requirement) or avatar.code in ^codes
  end

  def limit_by(query, limit, offset \\ 0) do
    from hero in query,
      limit: ^limit,
      offset: ^offset
  end

  def random(query) do
    from hero in query,
      order_by: fragment("RANDOM()")
  end

  def unarchived(query \\ Hero) do
    from hero in query,
      where: is_nil(hero.archived_at)
  end

  def finished_pve(query \\ Hero) do
    query |> finished() |> order_by_training_result()
  end

  defp order_by_training_result(query) do
    from hero in query,
      order_by: [
        desc: fragment("? + ?", hero.total_xp_farm, hero.total_gold_farm),
        desc: fragment("? - ?", hero.inserted_at, hero.finished_at)
      ]
  end

  def in_current_ranking_date(query \\ Hero) do
    last_week = Timex.now() |> Timex.shift(days: -7)

    from hero in query,
      where:
        (hero.league_tier >= ^@master_league_tier and hero.inserted_at > ^@current_ranking_date) or
          hero.inserted_at > ^last_week
  end

  def pve_ranked(query \\ Hero) do
    from hero in solo(non_bots(query)),
      where: not is_nil(hero.pve_ranking),
      order_by: [asc: hero.pve_ranking]
  end

  def exclude_ids(query, ids) do
    ids = Enum.filter(ids, & &1)
    if length(ids) > 0, do: from(hero in query, where: hero.id not in ^ids), else: query
  end

  def exclude_avatar_codes(query, []), do: query

  def exclude_avatar_codes(query, codes) do
    # A saved bot may use a different version of the same avatar.
    avatars = from a in Avatar, where: a.code in ^codes, select: a.id
    from hero in query, where: hero.avatar_id not in subquery(avatars)
  end

  def created_recently(query \\ non_bots(), hours_ago \\ 24) do
    ago = Timex.now() |> Timex.shift(hours: -hours_ago)

    from(hero in query,
      join: player in assoc(hero, :player),
      where: hero.inserted_at > ^ago,
      where: not is_nil(player.user_id),
      where: is_nil(player.bot_options)
    )
  end

  def with_avatar_ids(query, avatar_ids) do
    from hero in query, where: hero.avatar_id in ^avatar_ids
  end

  def with_ids(query, hero_ids) do
    from hero in query, where: hero.id in ^hero_ids
  end

  def created_before(query, time) do
    from hero in query, where: hero.inserted_at < ^time
  end

  def order_by_pvp(query) do
    from hero in query, order_by: [desc: [hero.total_gold_farm + hero.total_xp_farm], asc: hero.pve_ranking]
  end

  def finished_before(query \\ non_bots(), days_ago \\ Moba.available_hero_days()) do
    ago = Timex.now() |> Timex.shift(days: -days_ago)
    from hero in query, where: hero.finished_at <= ^ago
  end

  def finished_recently(query \\ non_bots(), hours_ago \\ 1) do
    ago = Timex.now() |> Timex.shift(hours: -hours_ago)
    from hero in query, where: hero.finished_at > ^ago
  end

  def unranked(query \\ Hero) do
    from hero in query, where: is_nil(hero.pve_ranking)
  end

  def top_ranked_for_players(player_ids) do
    from hero in load_avatar(),
      where: hero.player_id in ^player_ids,
      distinct: hero.player_id,
      order_by: [asc: hero.player_id, asc: hero.pve_ranking, desc: [hero.total_gold_farm + hero.total_xp_farm]]
  end
end
