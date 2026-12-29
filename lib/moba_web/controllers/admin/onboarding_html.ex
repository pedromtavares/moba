defmodule MobaWeb.Admin.OnboardingHTML do
  use MobaWeb, :html

  embed_templates "onboarding_html/*"

  defp report_path(period, true) when period != "today",
    do: ~p"/admin/onboarding?#{[period: period, window: "complete"]}"

  defp report_path(period, _), do: ~p"/admin/onboarding?#{[period: period]}"

  defp rate(_, 0), do: "—"
  defp rate(count, total), do: "#{Float.round(100 * count / total, 1)}%"

  defp duration(nil), do: "—"
  defp duration(t) when t < 1, do: "<1s"
  defp duration(t) when t < 60, do: "#{round(t)}s"
  defp duration(t) when t < 3600, do: "#{div(round(t), 60)}m #{rem(round(t), 60)}s"
  defp duration(t), do: "#{div(round(t), 3600)}h #{div(rem(round(t), 3600), 60)}m"
end
