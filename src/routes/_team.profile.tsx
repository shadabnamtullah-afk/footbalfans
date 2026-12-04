import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProfilePage } from "@/components/team/account";

export const Route = createFileRoute("/_team/profile")({
  head: () => ({
    meta: [
      { title: "Footballfans | پروفایل من" },
      { name: "description", content: "اطلاعات شخصی، شماره پیراهن، حاضری و پرداخت‌های شما." },
      { property: "og:title", content: "Footballfans | پروفایل من" },
      {
        property: "og:description",
        content: "اطلاعات شخصی، شماره پیراهن، حاضری و پرداخت‌های شما.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProfilePage,
});
