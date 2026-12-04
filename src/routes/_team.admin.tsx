import { createFileRoute, redirect } from "@tanstack/react-router";
import { AdminPage } from "@/components/team/account";

export const Route = createFileRoute("/_team/admin")({
  beforeLoad: async () => {
    const { getCurrentMember } = await import("@/lib/team/functions");
    const me = await getCurrentMember();
    if (me?.role !== "admin") throw redirect({ to: "/overview" });
  },
  head: () => ({
    meta: [
      { title: "Footballfans | پنل مدیریت" },
      { name: "description", content: "مدیریت عضویت و تایید هم‌تیمی‌های Footballfans." },
      { property: "og:title", content: "Footballfans | پنل مدیریت" },
      { property: "og:description", content: "مدیریت عضویت و تایید هم‌تیمی‌های Footballfans." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});
