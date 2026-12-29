defmodule MobaWeb.GuestCreationTest do
  use MobaWeb.ConnCase
  import Phoenix.LiveViewTest

  alias Moba.Repo
  alias Moba.Game.Schema.{Hero, Player, TrainingTeam}

  test "replayed submissions from the same pre-response session create one guest and hero", %{conn: conn} do
    session = conn |> get("/start") |> recycle()
    counts = {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)}

    first = post(session, "/start", build_params())
    retry = post(session, "/start", build_params())

    assert redirected_to(first) == "/training"
    assert redirected_to(retry) == "/training"
    assert get_session(first, :player_id) == get_session(retry, :player_id)
    assert {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)} == {elem(counts, 0) + 1, elem(counts, 1) + 1}
  end

  test "an existing guest session cannot create another player by reposting /start", %{conn: conn} do
    first = conn |> get("/start") |> recycle() |> post("/start", build_params())
    player_id = get_session(first, :player_id)
    hero_id = Game.get_player!(player_id).current_pve_hero_id
    counts = {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)}

    retry = first |> recycle() |> post("/start", build_params())
    assert redirected_to(retry) == "/"
    assert get_session(retry, :player_id) == player_id
    assert Game.get_player!(player_id).current_pve_hero_id == hero_id
    assert {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)} == counts
  end

  test "different guest sessions can deliberately choose the same build", %{conn: conn} do
    first = conn |> get("/start") |> recycle() |> post("/start", build_params())
    second = build_conn() |> get("/start") |> recycle() |> post("/start", build_params())
    refute get_session(first, :player_id) == get_session(second, :player_id)
  end

  test "a returning guest can invoke a new hero under the same player", %{conn: conn} do
    first = conn |> get("/start") |> recycle() |> post("/start", build_params())
    player_id = get_session(first, :player_id)
    original = Game.get_player!(player_id).current_pve_hero
    Game.archive_hero!(original)
    players = Repo.aggregate(Player, :count)

    {:ok, view, _} = first |> recycle() |> live("/new")

    roster = Jason.encode!(Test.TeamHelper.team_picks(%{user: nil}))
    view |> form("#team-draft-launch") |> render_submit(%{roster: roster})
    player = Game.get_player!(player_id)
    run = Game.TeamRuns.latest(Game.TeamRuns.scope(player), player_id)
    [opening] = Game.TeamRuns.encounters(Game.TeamRuns.scope(player), run.id)
    assert_redirect(view, "/matches/#{opening.match_id}")
    assert length(Game.TeamRuns.state(run).heroes |> Map.keys()) == 3
    assert player.current_pve_hero_id == nil
    assert Repo.aggregate(Player, :count) == players
  end

  test "a first-time guest submits the entire roster once", %{conn: conn} do
    counts = {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)}
    session = conn |> get("/") |> recycle()
    assert {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)} == counts

    picks = Test.TeamHelper.team_picks(%{user: nil})
    [first | _] = picks
    invalid = post(session, "/start", %{team: "true", roster: Jason.encode!([first, first, first])})
    assert redirected_to(invalid) == "/start"
    retry_page = invalid |> recycle() |> get("/start") |> html_response(200) |> LazyHTML.from_document()
    assert LazyHTML.query(retry_page, "#game-feedback [role=alert]") |> LazyHTML.text() =~ "three different"
    assert {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)} == counts

    params = %{team: "true", roster: Jason.encode!(picks)}
    first = post(session, "/start", params)
    retry = post(session, "/start", params)
    assert redirected_to(first) == redirected_to(retry)
    assert get_session(first, :player_id) == get_session(retry, :player_id)

    assert {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)} ==
             {elem(counts, 0) + 1, elem(counts, 1) + 1}

    player = Game.get_player!(get_session(first, :player_id))
    scope = Game.TeamRuns.scope(player)
    team = Game.TeamRuns.active(scope, player.id)
    assert team.phase == "engagement"
    assert [%{kind: :opening_match, match_id: id, turn: 1}] = Game.TeamRuns.encounters(scope, team.id)
    assert redirected_to(first) == "/matches/#{id}"
    assert Game.TeamRuns.state(team).turns_left == Moba.turns_per_tier() - 1
    refute get_session(first, :cache_key)
    assert first |> recycle() |> get("/start") |> redirected_to() == "/new"
  end

  test "an old form restores the original guest session after its hero was archived", %{conn: conn} do
    session = conn |> get("/start") |> recycle()
    first = post(session, "/start", build_params())
    player_id = get_session(first, :player_id)
    Game.get_player!(player_id).current_pve_hero |> Game.archive_hero!()

    retry = post(session, "/start", build_params())
    assert redirected_to(retry) == "/base"
    assert get_session(retry, :player_id) == player_id
    assert is_nil(Game.get_player!(player_id).current_pve_hero_id)
  end

  test "a submission without an established start session returns to the picker", %{conn: conn} do
    counts = {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)}
    roster = Jason.encode!(Test.TeamHelper.team_picks(%{user: nil}))

    for params <- [build_params(), %{team: "true", roster: roster}] do
      response = post(conn, "/start", params)
      assert redirected_to(response) == "/start"
      refute get_session(response, :player_id)
      refute get_session(response, :cache_key)
    end

    assert {Repo.aggregate(Player, :count), Repo.aggregate(TrainingTeam, :count)} == counts
  end

  test "a logged-in user cannot create a guest by posting the guest form", %{conn: conn} do
    hero = create_base_hero()
    counts = {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)}
    response = conn |> log_in_user(hero.player.user) |> post("/start", build_params())
    assert redirected_to(response) == "/"
    assert {Repo.aggregate(Player, :count), Repo.aggregate(Hero, :count)} == counts
  end

  test "an expired guest session returns to the public draft without a redirect loop", %{conn: conn} do
    response = conn |> init_test_session(%{player_id: -1}) |> get("/new")
    assert redirected_to(response) == "/start"
    refute get_session(response, :player_id)
    assert response |> recycle() |> get("/start") |> html_response(200)
  end

  test "an old anonymous form cannot restore a guest that has since become a registered account", %{conn: conn} do
    session = conn |> get("/start") |> recycle()
    first = post(session, "/start", build_params())
    player = Game.get_player!(get_session(first, :player_id))
    user = create_user()
    Game.update_player!(player, %{user_id: user.id})

    retry = post(session, "/start", build_params())
    assert redirected_to(retry) == "/users/log_in"
    assert is_nil(get_session(retry, :player_id))
  end

  defp build_params, do: %{"avatar" => base_avatar().id, "skills" => Enum.map(creation_skills(), & &1.id)}
end
