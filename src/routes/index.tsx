import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthPage } from "@/components/team/shared";
import { getCurrentMember } from "@/lib/team/functions";
import court from "@/assets/futsal-court.jpg.asset.json";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Footballfans | ورود به تیم" },
      {
        name: "description",
        content: "خانه تیم فوتسال Footballfans؛ ورود و ثبت‌نام با شماره واتساپ و رمز شخصی.",
      },
      { property: "og:title", content: "Footballfans | یک تیم، یک هدف" },
      {
        property: "og:description",
        content: "به تیم Footballfans بپیوند؛ بازی‌های هفتگی، رفاقت و خاطره‌های فوتسال.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: court.url },
      { name: "twitter:image", content: court.url },
    ],
  }),
  loader: async () => {
    const member = await getCurrentMember();
    if (member?.status === "approved") throw redirect({ to: "/overview", replace: true });
    return { member };
  },
  component: Home,
});
function Home() {
  const { member } = Route.useLoaderData();
  return <AuthPage initialMember={member} />;
}
