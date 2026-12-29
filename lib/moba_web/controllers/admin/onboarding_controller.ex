defmodule MobaWeb.Admin.OnboardingController do
  use MobaWeb, :controller

  def index(conn, params) do
    scope = %{user: conn.assigns.current_user}
    report = Moba.Admin.Onboarding.report(scope, params)

    conn
    |> put_resp_header("cache-control", "private, no-store")
    |> render(:index, layout: false, report: report)
  end
end
