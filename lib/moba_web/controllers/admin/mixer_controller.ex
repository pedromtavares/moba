defmodule MobaWeb.Admin.MixerController do
  use MobaWeb, :controller
  import Phoenix.Component, only: [to_form: 2]

  alias Moba.{SiteSettings, SoundMix}

  def index(conn, _params) do
    {low, high} = SoundMix.limits()
    sections = SoundMix.sections()

    render(conn, :index,
      layout: false,
      sections: sections,
      count: Enum.sum(Enum.map(sections, &length(&1.sounds))),
      form: to_form(SiteSettings.sound_gains(), as: :gains),
      low: low,
      high: high
    )
  end

  def update(conn, params) do
    case SiteSettings.update_sound_gains(conn.assigns.current_user, params["gains"]) do
      {:ok, setting} -> json(conn, %{gains: setting.sound_gains})
      {:error, :invalid_gains} -> conn |> put_status(:unprocessable_entity) |> json(%{error: "Invalid sound or gain."})
      {:error, :unauthorized} -> conn |> put_status(:forbidden) |> json(%{error: "Admin access required."})
    end
  end
end
