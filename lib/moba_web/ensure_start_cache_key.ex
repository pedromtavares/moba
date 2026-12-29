defmodule MobaWeb.EnsureStartCacheKey do
  import Plug.Conn

  def init(opts), do: opts

  def call(conn, _opts) do
    conn = if get_session(conn, :cache_key), do: conn, else: put_session(conn, :cache_key, UUID.uuid1())

    # Never reuse a guest credential as an analytics identifier.
    if get_session(conn, :onboarding_visit_id) || get_session(conn, :player_id) || conn.assigns.current_user,
      do: conn,
      else: put_session(conn, :onboarding_visit_id, Ecto.UUID.generate())
  end
end
