defmodule Moba.Repo.Migrations.AddSoundGainsToSiteSettings do
  use Ecto.Migration

  def change do
    alter table(:site_settings) do
      add :sound_gains, :map, null: false, default: %{}
    end
  end
end
