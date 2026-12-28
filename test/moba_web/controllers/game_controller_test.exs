defmodule MobaWeb.GameControllerTest do
  use MobaWeb.ConnCase

  test "the Ink entrance shows the current player and battle estimates", %{conn: conn} do
    totals = conn |> get("/landing/stats") |> json_response(200)
    assert Enum.sort(Map.keys(totals)) == ~w(battles players)

    document = conn |> get("/") |> html_response(200) |> LazyHTML.from_document()
    assert LazyHTML.query(document, "#landing-page") |> LazyHTML.attribute("data-landing") == ["ink"]
    assert Enum.empty?(LazyHTML.query(document, "#landing-page button"))
    assert LazyHTML.query(document, "#landing-entrance") |> LazyHTML.attribute("href") == ["/start"]
    assert LazyHTML.query(document, "#landing-sign-in") |> LazyHTML.attribute("href") == ["/users/log_in"]

    assert LazyHTML.query(document, "#landing-stats .landing-stat") |> LazyHTML.attribute("data-stat") ==
             ~w(players battles)

    for {key, expected} <- totals do
      value = document |> LazyHTML.query("#landing-stat-#{key} dd") |> LazyHTML.text()
      assert value =~ ~r/^\d{1,3}(,\d{3})*$/
      assert value |> String.replace(",", "") |> String.to_integer() == expected
    end
  end

  test "the cover and direct start serve one browser draft without a LiveView", %{conn: conn} do
    home = get(conn, "/")
    direct = home |> recycle() |> get("/start")
    assert is_binary(get_session(home, :cache_key))
    assert get_session(home, :cache_key) == get_session(direct, :cache_key)

    for {response, screen} <- [{home, "landing"}, {direct, "draft"}] do
      page = response |> html_response(200) |> LazyHTML.from_document()
      assert LazyHTML.query(page, "body") |> LazyHTML.attribute("data-screen") == [screen]
      assert Enum.empty?(LazyHTML.query(page, "[data-phx-main], [data-phx-session], [phx-hook], [phx-submit]"))
      assert Enum.empty?(LazyHTML.query(page, "#game-page[hidden]")) == (screen == "draft")
      assert Enum.empty?(LazyHTML.query(page, "#landing-page[inert]")) == (screen == "landing")

      sign_in = LazyHTML.query(page, "#invoke-modern > a#invoke-guest-sign-in[href='/users/log_in']")
      assert sign_in |> LazyHTML.text() |> String.trim() == "Sign in"

      assert Enum.count(
               LazyHTML.query(
                 page,
                 "#game-page #team-draft-launch[action='/start'][method=post] input[name=_csrf_token]"
               )
             ) == 1

      assert Enum.count(LazyHTML.query(page, "#team-draft-launch input[name=team][value=true]")) == 1
      assert Enum.count(LazyHTML.query(page, "#team-draft-launch input[name=roster][value='[]']")) == 1
      assert Enum.count(LazyHTML.query(page, "#team-draft-picks article")) == 3
      assert Enum.count(LazyHTML.query(page, "#game-feedback")) == 1

      assert LazyHTML.query(page, "#team-draft-begin[type=button][form=team-draft-launch]") |> LazyHTML.text() =~
               "Pick Juggernaut"

      data =
        page
        |> LazyHTML.query("#create-new #invoke-modern")
        |> LazyHTML.attribute("data-creation")
        |> hd()
        |> Jason.decode!()

      assert data["draft_mode"]
      refute data["role_filters"]
      assert data["draft_picks"] == []
      assert data["storage_key"] == "invoke:team-draft-#{get_session(home, :cache_key)}"

      assert Enum.sort(Enum.map(data["avatars"], & &1["code"])) ==
               Enum.sort(Enum.map(Game.list_creation_avatars(), & &1.code))

      skills = MapSet.new(data["skills"], & &1["id"])
      assert skills == MapSet.new(Game.list_creation_skills(1), &to_string(&1.id))

      for {role, builds} <- data["builds"] do
        assert Enum.map(builds, & &1["skills"]) ==
                 Enum.map(Game.skill_builds_for(role), fn {build, _} -> Enum.map(build, &to_string(&1.id)) end)

        assert Enum.all?(builds, fn build -> Enum.all?(build["skills"], &MapSet.member?(skills, &1)) end)
      end
    end
  end

  test "the guest draft includes the starter builds, ratings and ability viewer", %{conn: conn} do
    page = conn |> get("/start") |> html_response(200) |> LazyHTML.from_document()

    for {selector, label} <- [
          {"h1#invoke-start-heading", "Assemble your Team"},
          {"h2#invoke-hero-name", "Juggernaut"},
          {"[data-invoke-description]", "gamble on an even bigger finishing blow"},
          {".invoke-signature strong", "Omnislash"},
          {".invoke-signature [data-ultimate-summary]", "chance for maximum damage"},
          {"#invoke-build-0 button[aria-pressed=true]", "Blink Striker"},
          {"#invoke-build-0 .invoke-build-ability", "Blink Strike"},
          {"dialog#invoke-screen #invoke-screen-close[type=button]", "Back to draft"},
          {"dialog#invoke-screen #invoke-closeup[type=button][aria-pressed=false]", "Close-up"}
        ] do
      assert page |> LazyHTML.query(selector) |> LazyHTML.text() =~ label
    end

    assert Enum.count(LazyHTML.query(page, "#invoke-screen [data-preview-summary]")) == 1
    assert Enum.empty?(LazyHTML.query(page, "#invoke-preview, #invoke-stats-toggle"))

    assert Enum.count(
             LazyHTML.query(page, "#invoke-ultimate-art[aria-label='Play Omnislash'][aria-haspopup=dialog] img")
           ) == 1

    assert Enum.count(LazyHTML.query(page, ".invoke-details:not([hidden]) [role=meter]")) == 4
    assert Enum.count(LazyHTML.query(page, "#invoke-build-footer[hidden]")) == 1
    assert Enum.empty?(LazyHTML.query(page, "#invoke-screen [phx-click], #invoke-screen [type=submit]"))
    assert Enum.empty?(LazyHTML.query(page, ".invoke-role, #randomize-button, .team-draft-name img, #create-button"))

    assert Enum.empty?(
             LazyHTML.query(
               page,
               "#invoke-roster [data-invoke-action=filter], #invoke-roster [data-invoke-action=roster-page]"
             )
           )

    assert Enum.empty?(
             LazyHTML.query(
               page,
               ~s(#invoke-modern .invoke-energy, #invoke-modern [title*='data-kind="energy"'], .invoke-base-stats)
             )
           )

    for label <- ~w(Offense Defense Magic Speed) do
      assert Enum.count(LazyHTML.query(page, ~s(.invoke-attributes [role=meter][aria-label="#{label}"][aria-valuenow]))) ==
               1
    end
  end

  test "homepage and guest draft render the game title and description", %{conn: conn} do
    for path <- ["/", "/start"] do
      document = conn |> get(path) |> html_response(200) |> LazyHTML.from_document()

      assert LazyHTML.query(document, "title") |> LazyHTML.text() == "Browser MOBA - Free Strategy Game"

      assert LazyHTML.query(document, ~s(meta[name="description"])) |> LazyHTML.attribute("content") ==
               [
                 "Train custom heroes with MOBA abilities and items to battle against other players in turn based 3v3 team battles or 1v1 duels. Free to play."
               ]
    end
  end

  test "legacy account links redirect permanently to the current pages", %{conn: conn} do
    for {legacy, destination} <- [
          {"/registration/new", "/users/register"},
          {"/session/new", "/users/log_in"}
        ] do
      assert conn |> get(legacy) |> redirected_to(301) == destination

      query = "?utm_source=bookmark&campaign=old%20link"
      redirect = conn |> get(legacy <> query) |> redirected_to(301)
      assert redirect == destination <> query
      assert conn |> get(redirect) |> response(200)
    end
  end

  test "user has active pve hero and is redirected to training", %{conn: conn} do
    hero = create_base_hero()

    conn = conn |> log_in_user(hero.player.user) |> get("/")

    assert "/training" = redir_path = redirected_to(conn, 302)

    conn =
      conn
      |> recycle()
      |> log_in_user(hero.player.user)
      |> get(redir_path)

    assert html_response(conn, 200) =~ "Battle Log"
  end

  test "create as guest", %{conn: conn} do
    skills = Enum.map(creation_skills(), fn skill -> skill.id end)
    avatar = base_avatar().id

    conn = conn |> get("/start") |> recycle() |> post("/start", %{"skills" => skills, "avatar" => avatar})

    assert "/training" = redirected_to(conn, 302)
    assert get_session(conn, :player_id)
  end

  test "preview bookmarks redirect permanently and preserve queries and tokens", %{conn: conn} do
    for path <- [
          "/base",
          "/start",
          "/arena/edit",
          "/battles/42",
          "/matches/42",
          "/users/reset_password/token",
          "/users/settings/confirm_email/token"
        ] do
      destination = if path in ["", "/"], do: "/", else: path
      response = get(conn, "/new" <> path <> "?source=bookmark&tab=skins")
      assert redirected_to(response, 301) == destination <> "?source=bookmark&tab=skins"
    end
  end

  test "an already-open preview guest form creates a hero on the canonical routes", %{conn: conn} do
    response =
      conn
      |> get("/start")
      |> recycle()
      |> post("/new/start", %{"skills" => Enum.map(creation_skills(), & &1.id), "avatar" => base_avatar().id})

    assert redirected_to(response) == "/training"
    assert get_session(response, :player_id)
  end
end
