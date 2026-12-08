import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/team-live")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { requireMember, currentMember, supabaseAdmin } =
          await import("@/lib/team/session.server");
        let member;
        try {
          member = await requireMember();
        } catch {
          return new Response("Unauthorized", { status: 401 });
        }
        const encoder = new TextEncoder();
        let cleanup = () => {};
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            let closed = false;
            const channel = supabaseAdmin.channel(`team-live-${member.id}-${crypto.randomUUID()}`);
            const send = () => {
              if (!closed) controller.enqueue(encoder.encode("data: changed\n\n"));
            };
            for (const table of [
              "messages",
              "attendance",
              "posts",
              "tasks",
              "users",
              "matches",
              "transactions",
              "likes",
              "user_roles",
              "team_tasks",
              "match_timers",
              "timer_controllers",
            ])
              channel.on("postgres_changes", { event: "*", schema: "public", table }, send);
            channel.subscribe((status) => {
              if (status === "SUBSCRIBED") send();
            });
            const heartbeat = setInterval(async () => {
              try {
                const { data: u } = await supabaseAdmin
                  .from("users")
                  .select("status,session_version")
                  .eq("id", member.id)
                  .single();
                if (!u || u.status !== "approved" || u.session_version !== member.session_version) {
                  cleanup();
                  return;
                }
                if (!closed) controller.enqueue(encoder.encode(": heartbeat\n\n"));
              } catch {
                cleanup();
              }
            }, 25000);
            const lifetime = setTimeout(() => cleanup(), 5 * 60 * 1000);
            cleanup = () => {
              if (closed) return;
              closed = true;
              clearInterval(heartbeat);
              clearTimeout(lifetime);
              supabaseAdmin.removeChannel(channel);
              try {
                controller.close();
              } catch {}
            };
            request.signal.addEventListener("abort", cleanup, { once: true });
          },
          cancel() {
            cleanup();
          },
        });
        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-store",
            Connection: "keep-alive",
          },
        });
      },
    },
  },
});
