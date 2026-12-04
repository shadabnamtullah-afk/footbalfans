import { createFileRoute, redirect } from "@tanstack/react-router";
import { BudgetPage } from "@/components/team/finances";

export const Route = createFileRoute("/_team/budget")({
  head: () => ({
    meta: [
      { title: "Footballfans | صندوق تیم" },
      { name: "description", content: "گزارش شفاف درآمدها، هزینه‌ها و موجودی صندوق Footballfans." },
      { property: "og:title", content: "Footballfans | صندوق تیم" },
      {
        property: "og:description",
        content: "گزارش شفاف درآمدها، هزینه‌ها و موجودی صندوق Footballfans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BudgetPage,
});
