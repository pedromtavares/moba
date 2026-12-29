defmodule MobaWeb.GameController do
  alias Moba.{Admin, Game}
  use MobaWeb, :controller

  def index(conn, _params) do
    user = conn.assigns.current_user
    player_id = get_session(conn, :player_id)

    player =
      cond do
        player_id -> Game.get_player!(player_id)
        user -> Moba.player_for(user)
        true -> nil
      end

    hero = player && player.current_pve_hero
    team = player && Game.TeamRuns.active(Game.TeamRuns.scope(player), player.id)

    cond do
      team ->
        redirect(conn, to: "/training")

      hero && is_nil(hero.finished_at) ->
        redirect(conn, to: preview_path(conn, ~p"/training"))

      player ->
        redirect(conn, to: preview_path(conn, ~p"/base"))

      true ->
        entrance(conn, :landing)
    end
  end

  def start(conn, _params) do
    if get_session(conn, :player_id) || conn.assigns.current_user do
      redirect(conn, to: ~p"/new")
    else
      entrance(conn, :draft)
    end
  end

  def stats(conn, _params), do: json(conn, totals())

  defp totals, do: %{players: Admin.players_count(), battles: Admin.battles_count()}

  defp entrance(conn, screen) do
    conn
    |> assign(:counts, Map.new(totals(), fn {key, value} -> {key, format_number(value)} end))
    |> assign(:screen, screen)
    |> assign(:cache_key, get_session(conn, :cache_key))
    |> render(:homepage, layout: false)
  end

  def redirect_preview(conn, _params),
    do: redirect_permanently(conn, preview_path(conn, conn.request_path))

  def redirect_registration(conn, _params), do: redirect_permanently(conn, ~p"/users/register")
  def redirect_login(conn, _params), do: redirect_permanently(conn, ~p"/users/log_in")

  def redirect_tavern(conn, %{"avatar" => code}) when is_binary(code),
    do: redirect(conn, to: ~p"/base?#{%{avatar: code}}")

  def redirect_tavern(conn, _params), do: redirect(conn, to: ~p"/base")

  def create(conn, %{"team" => "true"} = params) do
    if get_session(conn, :player_id) || conn.assigns.current_user do
      redirect(conn, to: "/")
    else
      with key when is_binary(key) <- get_session(conn, :cache_key),
           {:ok, picks} <- Game.TeamTraining.decode_roster(params["roster"]),
           {:ok, player} <- Game.TeamRuns.start_guest_training(key, picks, get_session(conn, :onboarding_visit_id)) do
        if player.user_id do
          redirect(conn, to: "/users/log_in")
        else
          team = Game.TeamRuns.active(Game.TeamRuns.scope(player), player.id)

          conn
          |> delete_session(:cache_key)
          |> delete_session(:onboarding_visit_id)
          |> put_session(:player_id, player.id)
          |> redirect(to: Game.TrainingEncounters.after_draft(team))
        end
      else
        _ ->
          conn
          |> put_flash(:error, "Choose three different unlocked avatars and valid builds.")
          |> redirect(to: "/start")
      end
    end
  end

  def create(conn, %{"skills" => selected_skills, "avatar" => selected_avatar}) do
    cond do
      get_session(conn, :player_id) || conn.assigns.current_user ->
        redirect(conn, to: preview_path(conn, ~p"/"))

      session_key = get_session(conn, :cache_key) ->
        case Game.creation_loadout(nil, selected_avatar, selected_skills) do
          {:ok, avatar, skills} ->
            player = Game.start_guest!(session_key, avatar, skills)

            if player.user_id do
              redirect(conn, to: preview_path(conn, ~p"/users/log_in"))
            else
              path =
                if player.current_pve_hero && is_nil(player.current_pve_hero.finished_at),
                  do: ~p"/training",
                  else: ~p"/base"

              conn
              |> put_session(:player_id, player.id)
              |> redirect(to: preview_path(conn, path))
            end

          {:error, _} ->
            conn |> put_flash(:error, "Choose a valid starting build.") |> redirect(to: "/start")
        end

      true ->
        redirect(conn, to: preview_path(conn, ~p"/start"))
    end
  end

  defp redirect_permanently(conn, path) do
    path = if conn.query_string == "", do: path, else: path <> "?" <> conn.query_string
    conn |> put_status(:moved_permanently) |> redirect(to: path)
  end

  defp format_number(n) do
    "#{n}"
    |> to_charlist()
    |> Enum.reverse()
    |> Enum.chunk_every(3)
    |> Enum.map(&Enum.reverse(&1))
    |> Enum.reverse()
    |> Enum.join(",")
  end
end
