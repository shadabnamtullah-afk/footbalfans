import { createFileRoute, redirect } from "@tanstack/react-router";
import { getCurrentMember } from "@/lib/team/functions";
import { teamOptions } from "@/lib/team/queries";
import { TeamLayout } from "@/components/team/layout";
export const Route = createFileRoute("/_team")({
  beforeLoad: async () => {
    const member = await getCurrentMember();
    if (member?.status !== "approved") throw redirect({ to: "/", replace: true });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(teamOptions),
  component: TeamLayout,
});
