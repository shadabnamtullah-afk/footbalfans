import { createFileRoute } from "@tanstack/react-router";
import { FutsalPassTeammatePage } from "@/components/team/futsal-pass";

function PassTeammateRoute() {
  const { playerId } = Route.useParams();
  return <FutsalPassTeammatePage playerId={playerId} />;
}

export const Route = createFileRoute("/_team/pass/$playerId")({
  head: () => ({
    meta: [
      { title: "Footballfans | فوتسال پاس" },
      {
        name: "description",
        content: "کارت بازیکن و توانایی‌های هم‌تیمی در Footballfans.",
      },
      { property: "og:title", content: "Footballfans | فوتسال پاس" },
      {
        property: "og:description",
        content: "کارت بازیکن و توانایی‌های هم‌تیمی در Footballfans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PassTeammateRoute,
});
