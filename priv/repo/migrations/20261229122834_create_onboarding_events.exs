defmodule Moba.Repo.Migrations.CreateOnboardingEvents do
  use Ecto.Migration

  def change do
    create table(:onboarding_events) do
      add :visit_id, :uuid
      add :training_team_id, references(:training_teams, on_delete: :delete_all)
      add :event, :string, null: false
      add :turn, :integer, null: false, default: 0
      add :device, :string
      add :release, :string
      add :hero, :string
      add :build, :string
      timestamps(type: :naive_datetime_usec, updated_at: false)
    end

    create unique_index(:onboarding_events, [:visit_id, :event])
    create unique_index(:onboarding_events, [:training_team_id, :event, :turn])
    create index(:onboarding_events, [:inserted_at])
    create index(:training_teams, [:player_id, :id])
  end
end
