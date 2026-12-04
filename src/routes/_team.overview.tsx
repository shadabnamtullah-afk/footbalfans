import { createFileRoute, redirect } from "@tanstack/react-router";
import { Dashboard } from "@/components/team/matches";
import court from "@/assets/futsal-court.jpg.asset.json";
export const Route = createFileRoute("/_team/overview")({
  head: () => ({
    meta: [
      { title: "Footballfans | خانه تیم" },
      {
        name: "description",
        content: "برنامه بازی بعدی، خبرهای تیم، حاضری و موجودی صندوق در یک نگاه.",
      },
      { property: "og:title", content: "Footballfans | خانه تیم" },
      {
        property: "og:description",
        content: "برنامه بازی بعدی، خبرهای تیم، حاضری و موجودی صندوق در یک نگاه.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: court.url },
      { name: "twitter:image", content: court.url },
    ],
  }),
  component: Dashboard,
});
