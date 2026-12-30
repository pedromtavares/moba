defmodule MobaWeb.Admin.MixerControllerTest do
  use MobaWeb.ConnCase

  alias Moba.SiteSettings

  setup %{conn: conn} do
    admin = create_user() |> Ecto.Changeset.change(is_admin: true) |> Moba.Repo.update!()
    %{admin_conn: log_in_user(conn, admin)}
  end

  test "only admins can open or save the mix", %{conn: conn} do
    user = create_user()
    player = log_in_user(conn, user)
    changes = %{"decay" => -4}
    assert get(conn, ~p"/admin/mixer") |> redirected_to() == "/users/log_in"
    assert put(conn, ~p"/admin/mixer", gains: changes) |> redirected_to() == "/users/log_in"
    assert get(player, ~p"/admin/mixer") |> redirected_to() == "/"
    assert put(player, ~p"/admin/mixer", gains: changes) |> redirected_to() == "/"
    assert SiteSettings.update_sound_gains(user, changes) == {:error, :unauthorized}
    assert SiteSettings.sound_gains() == %{}
  end

  test "every recording and the layered Rupture have a single meter, fader and play control", %{admin_conn: conn} do
    html = get(conn, ~p"/admin/mixer") |> html_response(200) |> LazyHTML.from_document()
    files = Path.wildcard("assets/static/assets/faultline/*.mp3") |> Enum.map(&Path.basename(&1, ".mp3"))
    codes = LazyHTML.query(html, "#mixer-form article") |> LazyHTML.attribute("data-code")
    assert Enum.sort(codes) == Enum.sort(["rupture" | files])

    for selector <- ["canvas", ".mix-slider", ".mix-value", ".mix-play"] do
      assert length(LazyHTML.query(html, "#mixer-form article #{selector}") |> LazyHTML.to_tree()) == length(codes)
    end

    for {section, code} <- [
          impacts: "impact_basic",
          impacts: "impact_skill",
          impacts: "impact_ultimate",
          skills: "decay",
          ultimates: "laguna_blade",
          passives: "feast",
          states: "stunned",
          attacks: "blade",
          interface: "page"
        ] do
      assert LazyHTML.query(html, "#mixer-#{section} #mix-#{code}") |> LazyHTML.to_tree() != []
    end

    assert get(conn, ~p"/admin/settings") |> html_response(200) =~ ~s(href="/admin/mixer")
  end

  test "saving edits updates only selected gains and zero restores the original mix", %{admin_conn: conn} do
    assert save(conn, %{"decay" => -3.5, "rupture" => 2}) == %{"decay" => -3.5, "rupture" => 2}
    assert save(conn, %{"rupture" => 0, "stamp" => 1}) == %{"decay" => -3.5, "stamp" => 1}
    page = get(conn, ~p"/admin/mixer") |> html_response(200) |> LazyHTML.from_document()
    assert LazyHTML.attribute(LazyHTML.query(page, "#mix-slider-decay"), "value") == ["-3.5"]
    assert LazyHTML.attribute(LazyHTML.query(page, "#mix-slider-rupture"), "value") == ["0"]
    assert SiteSettings.sound_gains() == %{"decay" => -3.5, "stamp" => 1}
    assert SiteSettings.get().analytics_enabled == false
  end

  test "unknown keys, invalid numbers and malformed requests never partially update the mix", %{admin_conn: conn} do
    save(conn, %{"decay" => -3})

    for changes <- [
          nil,
          [],
          %{},
          %{"unknown" => 2},
          %{"feast" => 12.1},
          %{"blade" => 0.15},
          %{"blade" => -37},
          %{"shot" => "2"},
          %{"stamp" => %{}},
          %{"decay" => 7, "page" => false}
        ] do
      response =
        conn
        |> put_req_header("content-type", "application/json")
        |> put(~p"/admin/mixer", Jason.encode!(%{gains: changes}))

      assert json_response(response, 422)["error"]
      assert SiteSettings.sound_gains() == %{"decay" => -3}
    end
  end

  test "players load only saved channel trims in the landing and game layouts", %{admin_conn: admin, conn: conn} do
    changes = %{"decay" => -4.5, "rupture" => 2}
    save(admin, changes)

    hero = create_base_hero()
    player = conn |> log_in_user(hero.player.user) |> put_session(:player_id, hero.player_id)

    for response <- [get(conn, ~p"/"), get(player, ~p"/base")] do
      page = response |> html_response(200) |> LazyHTML.from_document()
      [settings] = page |> LazyHTML.query("body") |> LazyHTML.attribute("data-sound-gains")
      assert Jason.decode!(settings) == changes
    end
  end

  defp save(conn, changes) do
    conn
    |> put_req_header("content-type", "application/json")
    |> put(~p"/admin/mixer", Jason.encode!(%{gains: changes}))
    |> json_response(200)
    |> Map.fetch!("gains")
  end
end
