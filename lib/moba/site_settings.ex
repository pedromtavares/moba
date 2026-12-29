defmodule Moba.SiteSettings do
  import Ecto.Query, only: [from: 2]

  alias Moba.Accounts.Schema.User
  alias Moba.Repo
  alias Moba.SiteSettings.Setting
  alias Moba.SoundMix

  def get, do: Repo.get!(Setting, 1)

  def change(attrs \\ %{}), do: Setting.changeset(get(), attrs)

  def update(%User{is_admin: true}, attrs), do: get() |> Setting.changeset(attrs) |> Repo.update()
  def update(_, _attrs), do: {:error, :unauthorized}

  def sound_gains, do: Repo.one!(from s in Setting, where: s.id == 1, select: s.sound_gains)

  # Apply just the edited channels. Two open mixers can work on different sounds.
  def update_sound_gains(%User{is_admin: true}, changes) do
    if SoundMix.valid?(changes) do
      Repo.transact(fn ->
        setting = Repo.one!(from s in Setting, where: s.id == 1, lock: "FOR UPDATE")
        gains = setting.sound_gains |> Map.merge(changes) |> Map.reject(fn {_, db} -> db == 0 end)
        setting |> Ecto.Changeset.change(sound_gains: gains) |> Repo.update()
      end)
    else
      {:error, :invalid_gains}
    end
  end

  def update_sound_gains(_, _), do: {:error, :unauthorized}
end
