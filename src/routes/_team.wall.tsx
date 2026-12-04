import { createFileRoute, redirect } from "@tanstack/react-router";
import { WallPage } from "@/components/team/social";

export const Route = createFileRoute("/_team/wall")({
  head: () => ({
    meta: [
      { title: "Footballfans | رختکن تیم" },
      { name: "description", content: "اطلاعیه‌ها، عکس‌های بازی و گفتگوی زنده تیم Footballfans." },
      { property: "og:title", content: "Footballfans | رختکن تیم" },
      {
        property: "og:description",
        content: "اطلاعیه‌ها، عکس‌های بازی و گفتگوی زنده تیم Footballfans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WallPage,
});
