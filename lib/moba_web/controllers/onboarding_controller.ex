defmodule MobaWeb.OnboardingController do
  use MobaWeb, :controller

  def create(conn, params) do
    scope = %{
      user: conn.assigns.current_user,
      player_id: get_session(conn, :player_id),
      visit_id: get_session(conn, :onboarding_visit_id)
    }

    Moba.Onboarding.observe(scope, params)
    send_resp(conn, :no_content, "")
  end
end
