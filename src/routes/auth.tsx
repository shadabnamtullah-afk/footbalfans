import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthPage } from "@/components/team/shared";
import { getCurrentMember } from "@/lib/team/functions";
export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Footballfans | ثبت‌نام و ورود" },
      {
        name: "description",
        content: "حساب شخصی خود را برای عضویت در تیم فوتسال Footballfans بسازید.",
      },
      { property: "og:title", content: "عضویت در Footballfans" },
      { property: "og:description", content: "ورود با شماره واتساپ و رمز ۴ رقمی، بدون ایمیل." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async () => {
    const member = await getCurrentMember();
    if (member?.status === "approved") throw redirect({ to: "/overview", replace: true });
    return { member };
  },
  component: Auth,
});
function Auth() {
  const { member } = Route.useLoaderData();
  return <AuthPage initialMember={member} />;
}
