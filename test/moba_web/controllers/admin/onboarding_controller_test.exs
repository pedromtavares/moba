defmodule MobaWeb.Admin.OnboardingControllerTest do
  use MobaWeb.ConnCase, async: true
  import Test.TeamHelper
  alias Moba.{Admin.Onboarding, Repo}

  test "only admins can view onboarding and guest data is not exposed", %{conn: conn} do
    user = create_user()
    assert redirected_to(get(conn, ~p"/admin/onboarding")) == "/users/log_in"
    assert redirected_to(get(log_in_user(conn, user), ~p"/admin/onboarding")) == "/"
    assert Onboarding.report(%{user: user}, %{}) == {:error, :unauthorized}

    admin = create_user() |> Ecto.Changeset.change(is_admin: true) |> Repo.update!()
    conn = log_in_user(conn, admin)
    assert get(conn, ~p"/admin") |> html_response(200) =~ ~s(href="/admin/onboarding")

    empty = get(conn, ~p"/admin/onboarding?period=999") |> html_response(200) |> LazyHTML.from_document()
    assert LazyHTML.query(empty, "#onboarding-empty") |> Enum.count() == 1
    assert LazyHTML.query(empty, "#period-7[aria-current=page]") |> Enum.count() == 1

    player = Game.create_player!(%{})
    scope = %{user: nil, player_id: player.id}
    record = team_run(scope, player)

    {:ok, record} =
      Game.TeamRuns.update(scope, record, fn run ->
        run |> easy_target() |> Game.TeamTraining.battle(hd(run.targets[1]).id)
      end)

    {:ok, _} = Game.TeamRuns.update(scope, record, &finish_team(&1, scope))

    response = get(conn, ~p"/admin/onboarding?period=today")
    assert get_resp_header(response, "cache-control") == ["private, no-store"]
    doc = response |> html_response(200) |> LazyHTML.from_document()
    assert LazyHTML.query(doc, "#onboarding-teams strong") |> LazyHTML.text() == "1"
    assert LazyHTML.query(doc, "#onboarding-level_up strong") |> LazyHTML.text() == "100.0%"
    assert LazyHTML.query(doc, "#funnel-finish b") |> LazyHTML.text() == "1"
    assert LazyHTML.query(doc, "#onboarding-pending") |> LazyHTML.text() =~ "less than 24h"

    complete = get(conn, ~p"/admin/onboarding?period=30&window=complete") |> html_response(200)
    assert complete =~ "No eligible first teams"
  end
end
