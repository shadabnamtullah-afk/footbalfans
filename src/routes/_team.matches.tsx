import { createFileRoute, redirect } from "@tanstack/react-router";
import { MatchesPage } from "@/components/team/matches";

export const Route = createFileRoute("/_team/matches")({
  head: () => ({
    meta: [
      { title: "Footballfans | بازی‌های هفتگی" },
      {
        name: "description",
        content: "ثبت‌نام بازی‌های هفتگی فوتسال، بازیکنان حاضر و لیست انتظار.",
      },
      { property: "og:title", content: "Footballfans | بازی‌های هفتگی" },
      {
        property: "og:description",
        content: "ثبت‌نام بازی‌های هفتگی فوتسال، بازیکنان حاضر و لیست انتظار.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MatchesPage,
});
