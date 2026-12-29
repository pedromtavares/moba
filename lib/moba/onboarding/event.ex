defmodule Moba.Onboarding.Event do
  @moduledoc "A single anonymous draft milestone or first-team observation."
  use Ecto.Schema

  schema "onboarding_events" do
    field :visit_id, Ecto.UUID
    belongs_to :training_team, Moba.Game.Schema.TrainingTeam
    field :event, :string
    field :turn, :integer, default: 0
    field :device, :string
    field :release, :string
    field :hero, :string
    field :build, :string
    timestamps(type: :naive_datetime_usec, updated_at: false)
  end
end
