defmodule MobaWeb.OnboardingControllerTest do
  use MobaWeb.ConnCase, async: true
  import Test.TeamHelper
  alias Moba.{Onboarding.Event, Repo}

  test "the public draft links to exactly one saved team with a separate visit ID", %{conn: conn} do
    home = get(conn, ~p"/")
    visit = get_session(home, :onboarding_visit_id)
    assert {:ok, ^visit} = Ecto.UUID.cast(visit)
    refute visit == get_session(home, :cache_key)
    draft = home |> recycle() |> get(~p"/start")
    assert get_session(draft, :onboarding_visit_id) == visit

    for step <-
          ~w(landing_viewed play_clicked draft_viewed hero_picked_1 hero_picked_2 hero_picked_3 hero_picked_3 team_created) do
      record(recycle(draft), %{event: step, device: "mobile"})
    end

    assert Repo.aggregate(Event, :count) == 6
    assert Enum.all?(Repo.all(Event), &(&1.visit_id == visit && &1.device == "mobile"))

    created = recycle(draft) |> post(~p"/start", team: "true", roster: Jason.encode!(team_picks(%{user: nil})))
    assert redirected_to(created) =~ ~r{^/matches/\d+$}
    refute get_session(created, :onboarding_visit_id)
    player_id = get_session(created, :player_id)
    team = Game.TeamRuns.latest(%{user: nil, player_id: player_id}, player_id)
    event = Repo.get_by!(Event, event: "team_created")
    assert event.training_team_id == team.id
    assert event.visit_id == visit
    assert is_binary(event.release)
    record(recycle(created), %{event: "landing_viewed", device: "desktop"})
    assert Repo.get_by!(Event, event: "battle_started").training_team_id == team.id
    assert Repo.aggregate(Event, :count) == 8

    report = Admin.Onboarding.report(%{user: %{is_admin: true}}, %{})
    assert report.visits == 1
    assert {:device, _, [%{name: "mobile"}]} = List.keyfind(report.breakdowns, :device, 0)
    assert Enum.all?(report.draft, &(&1.count == 1 && &1.base == 1))
  end

  test "browser observations are bounded, idempotent and cannot claim outcomes or other teams", %{conn: conn} do
    player = Game.create_player!(%{})
    other = Game.create_player!(%{})
    team = team_run(%{user: nil, player_id: player.id}, player)
    guest = log_in_player(conn, player_id: player.id)
    valid = %{event: "player_turn_ready", turn: 3, team: team.id, device: "desktop"}
    record(conn, valid)
    record(log_in_player(conn, player_id: other.id), valid)

    for invalid <- [
          %{valid | turn: 0},
          %{valid | turn: 101},
          %{valid | turn: "3"},
          %{valid | device: "unknown"},
          %{valid | event: "training_viewed"},
          %{valid | event: "skill_spent", turn: 0},
          %{valid | event: "level_up", turn: 0},
          %{valid | event: "battle_started", turn: 0},
          %{valid | team: -1},
          %{valid | team: 9_223_372_036_854_775_808}
        ],
        do: record(guest, invalid)

    assert [%{event: "team_created"}] = Repo.all(Event)

    for _ <- 1..2, do: record(guest, valid)
    record(guest, %{valid | turn: 1})
    record(guest, %{valid | turn: 0, event: "training_viewed"})
    assert Repo.aggregate(Event, :count) == 4

    user = create_user()
    player |> Ecto.Changeset.change(user_id: user.id) |> Repo.update!()
    record(guest, %{valid | turn: 5})
    assert Repo.aggregate(Event, :count) == 4
    signed_in = log_in_user(conn, user) |> put_session(:player_id, player.id)
    record(signed_in, %{valid | turn: 5})
    assert Repo.aggregate(Event, :count) == 5
  end

  defp record(conn, payload) do
    response =
      conn |> put_req_header("content-type", "application/json") |> post(~p"/onboarding/events", Jason.encode!(payload))

    assert response(response, 204) == ""
  end
end
