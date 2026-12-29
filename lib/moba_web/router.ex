defmodule MobaWeb.Router do
  use MobaWeb, :router

  import MobaWeb.UserAuth
  import Phoenix.LiveDashboard.Router

  if Mix.env() == :dev do
    forward "/dev/mailbox", Plug.Swoosh.MailboxPreview
  end

  pipeline :browser do
    plug :accepts, ["html"]
    plug :fetch_session
    plug :fetch_live_flash
    plug :protect_from_forgery
    plug :put_secure_browser_headers
    plug :fetch_current_user
  end

  pipeline :base_layout do
    plug :put_root_layout, {MobaWeb.LayoutView, :root}
  end

  pipeline :admin_layout do
    plug :put_root_layout, {MobaWeb.LayoutView, :admin}
  end

  pipeline :protected do
    plug :require_authenticated_user
  end

  pipeline :player_protected do
    plug MobaWeb.PlayerAuth
  end

  pipeline :admin_protected do
    plug MobaWeb.AdminAuth
  end

  pipeline :ensure_start_cache_key do
    plug MobaWeb.EnsureStartCacheKey
  end

  scope "/" do
    pipe_through [:browser]

    get "/landing/stats", MobaWeb.GameController, :stats
    get "/tavern", MobaWeb.GameController, :redirect_tavern
    get "/registration/new", MobaWeb.GameController, :redirect_registration
    get "/session/new", MobaWeb.GameController, :redirect_login
  end

  scope "/", MobaWeb do
    pipe_through [:browser, :player_protected, :base_layout]

    get "/auth", AuthController, :start
    get "/auth/:provider", AuthController, :request
    get "/auth/:provider/callback", AuthController, :callback
  end

  scope "/", MobaWeb do
    pipe_through [:browser, :ensure_start_cache_key]

    get "/", GameController, :index
    get "/start", GameController, :start
  end

  scope "/", MobaWeb do
    pipe_through [:browser]

    post "/start", GameController, :create
    post "/onboarding/events", OnboardingController, :create
  end

  # The cinematic design is the default on canonical game routes.
  scope "/", MobaWeb.V2 do
    pipe_through [:browser, :player_protected]

    live_session :v2_game,
      session: %{"preview" => true},
      on_mount: [
        MobaWeb.V2.Hooks.RequireAuth,
        MobaWeb.V2.Hooks.LoadGameState
      ],
      root_layout: {MobaWeb.V2.Layouts, :root} do
      live "/base", DashboardLive

      live "/new", DraftLive
      live "/new/solo", CreateLive
      live "/training", TrainingLive
      live "/battles", BattlesLive
      live "/battles/:id", BattleLive
      live "/arena", ArenaLive, :index
      live "/arena/edit", ArenaLive, :edit, as: :edit_arena
      live "/arena/:id", DuelLive
      live "/matches/:match_id/battles", BattleLive, :match_battles
      live "/matches/:id", MatchLive
      live "/library", LibraryLive
      live "/community", CommunityLive
      live "/user/:id", PlayerLive
      live "/player/:player_id", PlayerLive, :show, as: :player
      live "/hero/:id", HeroLive
      live "/teams/:id", TeamLive
    end
  end

  # Keep bookmarked preview URLs and forms working after the rollout.
  scope "/new", MobaWeb do
    pipe_through [:browser]
    get "/*path", GameController, :redirect_preview
    post "/start", GameController, :create
    post "/users/log_in", UserSessionController, :create
    delete "/users/log_out", UserSessionController, :delete
  end

  scope "/admin", MobaWeb do
    pipe_through [:browser, :protected, :admin_protected]

    resources "/skills", Admin.SkillController
    resources "/items", Admin.ItemController
    resources "/avatars", Admin.AvatarController
    resources "/users", Admin.UserController
    resources "/skins", Admin.SkinController

    get "/settings", Admin.SettingsController, :edit
    put "/settings", Admin.SettingsController, :update

    get "/mixer", Admin.MixerController, :index
    put "/mixer", Admin.MixerController, :update

    get "/onboarding", Admin.OnboardingController, :index

    live_dashboard "/dashboard", metrics: MobaWeb.Telemetry, ecto_repos: [Moba.Repo]

    get "/", Admin.UserController, :index
  end

  ## Authentication routes

  scope "/", MobaWeb do
    pipe_through [:browser, :redirect_if_user_is_authenticated]

    live_session :redirect_if_user_is_authenticated,
      session: %{"preview" => true},
      root_layout: {MobaWeb.LayoutView, :root},
      on_mount: [{MobaWeb.Preview, :default}, {MobaWeb.UserAuth, :redirect_if_user_is_authenticated}] do
      live "/users/register", UserRegistrationLive, :new
      live "/users/log_in", UserLoginLive, :new
      live "/users/reset_password", UserForgotPasswordLive, :new
      live "/users/reset_password/:token", UserResetPasswordLive, :edit
    end

    post "/users/log_in", UserSessionController, :create
  end

  scope "/", MobaWeb do
    pipe_through [:browser, :require_authenticated_user]

    live_session :require_authenticated_user,
      session: %{"preview" => true},
      root_layout: {MobaWeb.LayoutView, :root},
      on_mount: [{MobaWeb.Preview, :default}, {MobaWeb.UserAuth, :ensure_authenticated}] do
      live "/users/settings", UserSettingsLive, :edit
      live "/users/settings/confirm_email/:token", UserSettingsLive, :confirm_email
    end
  end

  scope "/", MobaWeb do
    pipe_through [:browser]

    delete "/users/log_out", UserSessionController, :delete

    # Invitations must be openable while signed out; only POST redeems the token.
    get "/return", ReturnController, :show
    post "/return/check", ReturnController, :check
    post "/return", ReturnController, :enter

    live_session :current_user,
      session: %{"preview" => true},
      root_layout: {MobaWeb.LayoutView, :root},
      on_mount: [{MobaWeb.Preview, :default}, {MobaWeb.UserAuth, :mount_current_user}] do
      live "/users/confirm/:token", UserConfirmationLive, :edit
      live "/users/confirm", UserConfirmationInstructionsLive, :new
    end
  end
end
