import { createFileRoute } from "@tanstack/react-router";
import { FutsalPassPage } from "@/components/team/futsal-pass";

export const Route = createFileRoute("/_team/pass")({
  head: () => ({
    meta: [
      { title: "Footballfans | فوتسال پاس" },
      {
        name: "description",
        content: "کارت بازیکن و توانایی‌های شما در Footballfans.",
      },
      { property: "og:title", content: "Footballfans | فوتسال پاس" },
      {
        property: "og:description",
        content: "کارت بازیکن و توانایی‌های شما در Footballfans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FutsalPassPage,
});
