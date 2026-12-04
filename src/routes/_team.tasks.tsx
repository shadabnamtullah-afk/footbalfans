import { createFileRoute, redirect } from "@tanstack/react-router";
import { TasksPage } from "@/components/team/finances";

export const Route = createFileRoute("/_team/tasks")({
  head: () => ({
    meta: [
      { title: "Footballfans | تقسیم کارها" },
      { name: "description", content: "مسئولیت‌های تیم، مهلت انجام و کارهای هم‌تیمی‌ها." },
      { property: "og:title", content: "Footballfans | تقسیم کارها" },
      { property: "og:description", content: "مسئولیت‌های تیم، مهلت انجام و کارهای هم‌تیمی‌ها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TasksPage,
});
