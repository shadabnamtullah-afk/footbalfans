import { createFileRoute, redirect } from "@tanstack/react-router";
import { LeaderboardPage } from "@/components/team/matches";

export const Route = createFileRoute("/_team/leaderboard")({
  head: () => ({
    meta: [
      { title: "Footballfans | جدول حاضری" },
      {
        name: "description",
        content: "رتبه‌بندی حاضری هم‌تیمی‌های Footballfans در بازی‌های هفتگی.",
      },
      { property: "og:title", content: "Footballfans | جدول حاضری" },
      {
        property: "og:description",
        content: "رتبه‌بندی حاضری هم‌تیمی‌های Footballfans در بازی‌های هفتگی.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LeaderboardPage,
});
