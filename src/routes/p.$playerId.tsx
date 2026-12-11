import { createFileRoute } from "@tanstack/react-router";
import { FutsalPassPublicPage } from "@/components/team/futsal-pass";

// Public guest pass (WhatsApp share link): opens without login, read-only.
// Only whitelisted card data is served (getPublicFutsalPass).
function PublicPassRoute() {
  const { playerId } = Route.useParams();
  return <FutsalPassPublicPage playerId={playerId} />;
}

export const Route = createFileRoute("/p/$playerId")({
  head: () => ({
    meta: [
      { title: "Footballfans | فوتسال پاس" },
      {
        name: "description",
        content: "کارت بازیکن و توانایی‌های او در Footballfans.",
      },
      { property: "og:title", content: "Footballfans | فوتسال پاس" },
      {
        property: "og:description",
        content: "کارت بازیکن و توانایی‌های او در Footballfans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PublicPassRoute,
});
