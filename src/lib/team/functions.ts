import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authSchema, pinSchema, type Member } from "./rules";
import type { Json } from "@/integrations/supabase/types";
import { applyOp, emptyTimer, normalizeTimerState, timerOpSchema, type TimerState } from "./timer";
const id = z.string().uuid();
export const getCurrentMember = createServerFn({ method: "GET" }).handler(async () => {
  const { currentMember } = await import("./session.server");
  return currentMember();
});
export const authenticate = createServerFn({ method: "POST" })
  .inputValidator(authSchema)
  .handler(async ({ data }) => {
    const { supabaseAdmin, pinDigest, session } = await import("./session.server");
    const { data: result, error } = await supabaseAdmin.rpc("team_auth", {
      p_phone: data.phone,
      p_pin: await pinDigest(data.pin),
      p_name: data.name,
      p_register: data.register,
      p_key: `phone:${data.phone}`,
    });
    if (error) throw new Error("ورود انجام نشد؛ دوباره امتحان کن.");
    const parsed = z
      .object({
        error: z.string().optional(),
        id: z.string().optional(),
        session_version: z.number().optional(),
      })
      .passthrough()
      .parse(result);
    if (parsed.error) throw new Error(parsed.error);
    if (!parsed.id || !parsed.session_version) throw new Error("ورود انجام نشد.");
    const s = await session();
    await s.update({ userId: parsed.id, version: parsed.session_version });
    return { success: true };
  });
export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  const { session } = await import("./session.server");
  await (await session()).clear();
  return true;
});
export const getTeamState = createServerFn({ method: "GET" }).handler(async () => {
  const { requireMember, supabaseAdmin } = await import("./session.server");
  const me = await requireMember();
  const membersQuery = supabaseAdmin
    .from("users")
    .select("id,full_name,avatar_url,position,jersey_number,status,created_at,user_roles(role)")
    .order("created_at")
    .limit(300);
  if (me.role !== "admin") membersQuery.eq("status", "approved");
  const [results, phones] = await Promise.all([
    Promise.all([
      membersQuery,
      supabaseAdmin
        .from("matches")
        .select("*,attendance(user_id,response,created_at)")
        .order("starts_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("transactions")
        .select("*")
        .order("occurred_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("tasks").select("*").order("due_date").limit(300),
      supabaseAdmin
        .from("posts")
        .select("*,likes(user_id)")
        .order("created_at", { ascending: false })
        .limit(30),
      supabaseAdmin.from("messages").select("*").order("created_at", { ascending: false }).limit(50),
      supabaseAdmin.rpc("team_summary"),
      supabaseAdmin.from("team_tasks").select("*").order("created_at", { ascending: false }).limit(300),
    ]),
    me.role === "admin"
      ? supabaseAdmin.from("users").select("id,whatsapp_number").limit(300)
      : Promise.resolve(null),
  ]);
  for (const r of results)
    if (r.error) throw new Error("اطلاعات تیم دریافت نشد. دوباره امتحان کن.");
  const [members, matches, transactions, tasks, posts, messages, summary, teamTasks] = results;
  const memberRows: Member[] = (members?.data ?? []).map((u) => ({
    ...u,
    role: u.user_roles?.role ?? "member",
  }));
  if (phones) {
    for (const m of memberRows) {
      const p = phones.data?.find((p) => p.id === m.id);
      if (p) m.whatsapp_number = p.whatsapp_number;
    }
  }
  const avatarPaths = [
    ...new Set(
      [me.avatar_url, ...memberRows.map((m) => m.avatar_url)].filter((p): p is string => !!p),
    ),
  ];
  const avatarUrlsPromise = avatarPaths.length
    ? supabaseAdmin.storage.from("team-images").createSignedUrls(avatarPaths, 3600)
    : Promise.resolve({ data: null });
  const postRowsPromise = Promise.all(
    (posts?.data ?? []).map(async (p) => {
      let image_url: string | null = null;
      if (p.image_path) {
        const { data } = await supabaseAdmin.storage
          .from("team-images")
          .createSignedUrl(p.image_path, 3600);
        image_url = data?.signedUrl ?? null;
      }
      return { ...p, image_url };
    }),
  );
  const [{ data: urls }, postRows] = await Promise.all([avatarUrlsPromise, postRowsPromise]);
  if (avatarPaths.length) {
    for (const m of [me, ...memberRows]) {
      m.avatar_path = m.avatar_url;
      m.avatar_url = urls?.find((u) => u.path === m.avatar_path)?.signedUrl ?? null;
    }
  } else me.avatar_path = null;
  return {
    me,
    members: memberRows,
    matches: matches?.data ?? [],
    transactions: transactions?.data ?? [],
    tasks: tasks?.data ?? [],
    teamTasks: (teamTasks?.data ?? []).filter(
      (task) => me.role === "admin" || task.assignee_ids.includes(me.id),
    ),
    posts: postRows,
    messages: (messages?.data ?? []).reverse(),
    summary: z
      .object({
        balance: z.number(),
        income: z.number(),
        expense: z.number(),
        past_matches: z.number(),
        stats: z.array(z.object({ id: z.string(), games: z.number() })),
      })
      .parse(summary?.data),
  };
});
export type TeamState = Awaited<ReturnType<typeof getTeamState>>;
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rsvp"), matchId: id, response: z.enum(["in", "out"]) }),
  z.object({
    action: z.literal("match"),
    id: id.optional(),
    title: z.string().trim().min(1).max(80),
    starts_at: z.iso.datetime(),
    location: z.string().trim().min(1).max(150),
    max_players: z.number().int().min(2).max(30),
    cost: z.number().int().min(0).max(100000000),
  }),
  z.object({
    action: z.literal("transaction"),
    id: id.optional(),
    kind: z.enum(["income", "expense"]),
    amount: z.number().int().positive().max(1000000000),
    description: z.string().trim().min(1).max(300),
    member_id: id.nullable(),
    occurred_at: z.iso.date(),
  }),
  z.object({
    action: z.literal("task"),
    title: z.string().trim().min(1).max(200),
    user_id: id,
    due_date: z.iso.date(),
  }),
  z.object({ action: z.literal("complete"), id: id }),
  z.object({
    action: z.literal("teamTask"),
    title: z.string().trim().min(1).max(200),
    assignee_ids: z.array(id).min(1).max(30),
    match_id: id.nullable(),
  }),
  z.object({ action: z.literal("teamTaskStatus"), id: id, status: z.enum(["pending", "done"]) }),
  z.object({ action: z.literal("teamTaskDelete"), id: id }),
  z.object({ action: z.literal("timerController"), id: id, allow: z.boolean() }),
  z.object({
    action: z.literal("post"),
    kind: z.enum(["announcement", "photo"]),
    body: z.string().trim().min(1).max(2000),
    image_path: z.string().max(300).nullable(),
  }),
  z.object({ action: z.literal("like"), id: id }),
  z.object({ action: z.literal("message"), body: z.string().trim().min(1).max(1000) }),
  z.object({
    action: z.literal("member"),
    id: id,
    change: z.enum(["approved", "rejected", "inactive", "admin", "member"]),
  }),
  z.object({
    action: z.literal("profile"),
    full_name: z.string().trim().min(2).max(80),
    position: z.enum(["بازیکن", "دروازه‌بان", "مدافع", "مهاجم"]),
    jersey_number: z.number().int().min(0).max(99).nullable(),
    avatar_url: z.string().max(300).nullable(),
  }),
  z.object({ action: z.literal("pin"), current: pinSchema, next: pinSchema }),
]);
export const teamAction = createServerFn({ method: "POST" })
  .inputValidator(actionSchema)
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin, pinDigest, session } = await import("./session.server");
    const me = await requireMember();
    // Best-effort audit logging: a failed insert must never fail the admin action.
    const recordAudit = async (
      action: string,
      targetUserId?: string | null,
      detail?: Json | null,
    ) => {
      try {
        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: me.id,
          action,
          target_user_id: targetUserId ?? null,
          detail: detail ?? null,
        });
      } catch {
        // Logging is best-effort only.
      }
    };
    // Set inside the switch; written only after the action succeeded.
    let audit: {
      action: string;
      targetUserId?: string | null;
      detail?: Json | null;
    } | null = null;
    let result;
    const admin = () => {
      if (me.role !== "admin") throw new Error("این کار فقط برای مدیر تیم است.");
    };
    switch (data.action) {
      case "rsvp":
        result = await supabaseAdmin.rpc("team_rsvp", {
          p_user: me.id,
          p_match: data.matchId,
          p_response: data.response,
        });
        break;
      case "match":
        admin();
        if (new Date(data.starts_at) <= new Date())
          throw new Error("تاریخ بازی باید در آینده باشد.");
        {
          const row = {
            title: data.title,
            starts_at: data.starts_at,
            location: data.location,
            max_players: data.max_players,
            cost: data.cost,
            created_by: me.id,
          };
          result = data.id
            ? await supabaseAdmin.from("matches").update(row).eq("id", data.id)
            : await supabaseAdmin.from("matches").insert(row);
          audit = {
            action: data.id ? "match.updated" : "match.created",
            detail: { title: data.title, starts_at: data.starts_at },
          };
        }
        break;
      case "transaction":
        admin();
        if (data.kind === "income" && !data.member_id)
          throw new Error("نام پرداخت‌کننده را انتخاب کن.");
        {
          const row = {
            kind: data.kind,
            amount: data.amount,
            description: data.description,
            member_id: data.member_id,
            occurred_at: data.occurred_at,
            created_by: me.id,
          };
          result = data.id
            ? await supabaseAdmin.from("transactions").update(row).eq("id", data.id)
            : await supabaseAdmin.from("transactions").insert(row);
          audit = {
            action: data.id ? "transaction.updated" : "transaction.created",
            targetUserId: data.member_id,
            detail: { kind: data.kind, amount: data.amount, description: data.description },
          };
        }
        break;
      case "task":
        admin();
        {
          const target = await supabaseAdmin
            .from("users")
            .select("status")
            .eq("id", data.user_id)
            .single();
          if (target.data?.status !== "approved") throw new Error("عضو تاییدشده را انتخاب کن.");
        }
        result = await supabaseAdmin
          .from("tasks")
          .insert({
            title: data.title,
            user_id: data.user_id,
            due_date: data.due_date,
            created_by: me.id,
          });
        break;
      case "complete":
        result = await supabaseAdmin
          .from("tasks")
          .update({ completed: true })
          .eq("id", data.id)
          .eq("user_id", me.id);
        break;
      case "teamTask": {
        admin();
        const ids = [...new Set(data.assignee_ids)];
        const ok = await supabaseAdmin.from("users").select("id").in("id", ids).eq("status", "approved");
        if (ok.error) throw new Error("اعضای مسئول دریافت نشدند.");
        if ((ok.data?.length ?? 0) !== ids.length) throw new Error("عضو تاییدشده را انتخاب کن.");
        result = await supabaseAdmin.from("team_tasks").insert({
          title: data.title,
          assignee_ids: ids,
          match_id: data.match_id,
          created_by: me.id,
        });
        break;
      }
      case "teamTaskStatus": {
        const row = await supabaseAdmin
          .from("team_tasks")
          .select("assignee_ids")
          .eq("id", data.id)
          .maybeSingle();
        if (row.error) throw new Error("مسئولیت پیدا نشد.");
        if (!row.data) throw new Error("مسئولیت پیدا نشد.");
        if (me.role !== "admin" && !row.data.assignee_ids.includes(me.id))
          throw new Error("این کار به تو سپرده نشده است.");
        result = await supabaseAdmin.from("team_tasks").update({ status: data.status }).eq("id", data.id);
        break;
      }
      case "teamTaskDelete":
        admin();
        result = await supabaseAdmin.from("team_tasks").delete().eq("id", data.id);
        break;
      case "timerController":
        admin();
        result = data.allow
          ? await supabaseAdmin.from("timer_controllers").upsert({ user_id: data.id })
          : await supabaseAdmin.from("timer_controllers").delete().eq("user_id", data.id);
        audit = {
          action: data.allow ? "timerController.allowed" : "timerController.removed",
          targetUserId: data.id,
        };
        break;
      case "post":
        if (data.kind === "announcement") admin();
        if (data.kind === "photo" && (!data.image_path || !data.image_path.startsWith(`${me.id}/`)))
          throw new Error("ابتدا عکس خودت را بارگذاری کن.");
        result = await supabaseAdmin
          .from("posts")
          .insert({
            user_id: me.id,
            kind: data.kind,
            body: data.body,
            image_path: data.image_path,
          });
        break;
      case "like":
        {
          const { data: like } = await supabaseAdmin
            .from("likes")
            .select("user_id")
            .eq("post_id", data.id)
            .eq("user_id", me.id)
            .maybeSingle();
          result = like
            ? await supabaseAdmin.from("likes").delete().eq("post_id", data.id).eq("user_id", me.id)
            : await supabaseAdmin.from("likes").insert({ post_id: data.id, user_id: me.id });
        }
        break;
      case "message":
        result = await supabaseAdmin.from("messages").insert({ user_id: me.id, body: data.body });
        break;
      case "member":
        admin();
        if (data.id === me.id)
          throw new Error("وضعیت حساب خودت را از این بخش نمی‌توانی تغییر بدهی.");
        if (data.change === "admin" || data.change === "member") {
          result = await supabaseAdmin
            .from("user_roles")
            .update({ role: data.change })
            .eq("user_id", data.id);
        } else {
          const target = await supabaseAdmin
            .from("users")
            .select("session_version")
            .eq("id", data.id)
            .single();
          result = await supabaseAdmin
            .from("users")
            .update({
              status: data.change,
              session_version:
                (target.data?.session_version ?? 0) + (data.change === "approved" ? 0 : 1),
            })
            .eq("id", data.id);
        }
        audit = { action: `member.${data.change}`, targetUserId: data.id };
        break;
      case "profile":
        if (data.avatar_url && !data.avatar_url.startsWith(`${me.id}/`))
          throw new Error("عکس پروفایل معتبر نیست.");
        result = await supabaseAdmin
          .from("users")
          .update({
            full_name: data.full_name,
            position: data.position,
            jersey_number: data.jersey_number,
            avatar_url: data.avatar_url,
          })
          .eq("id", me.id);
        break;
      case "pin": {
        const s = await session();
        const { data: ok, error } = await supabaseAdmin.rpc("team_pin_change", {
          p_user: me.id,
          p_current: await pinDigest(data.current),
          p_next: await pinDigest(data.next),
        });
        if (error || !ok) throw new Error("رمز فعلی درست نیست.");
        await s.update({ userId: me.id, version: (me.session_version ?? 1) + 1 });
        return true;
      }
    }
    if (result?.error)
      throw new Error(
        result.error.message.includes("ثبت‌نام")
          ? result.error.message
          : "ذخیره نشد؛ اطلاعات را بررسی و دوباره امتحان کن.",
      );
    if (audit) await recordAudit(audit.action, audit.targetUserId, audit.detail);
    return true;
  });
export const getUploadUrl = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      type: z.enum(["image/jpeg", "image/png", "image/webp"]),
      size: z
        .number()
        .positive()
        .max(8 * 1024 * 1024),
    }),
  )
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    const path = `${me.id}/${crypto.randomUUID()}.${data.type === "image/png" ? "png" : data.type === "image/webp" ? "webp" : "jpg"}`;
    const { data: upload, error } = await supabaseAdmin.storage
      .from("team-images")
      .createSignedUploadUrl(path);
    if (error || !upload) throw new Error("بارگذاری عکس آماده نشد.");
    return { path, url: upload.signedUrl };
  });
export const getAvatarUrl = createServerFn({ method: "POST" })
  .inputValidator(z.object({ path: z.string().max(300) }))
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    await requireMember();
    const { data: result } = await supabaseAdmin.storage
      .from("team-images")
      .createSignedUrl(data.path, 3600);
    return result?.signedUrl ?? null;
  });
export const getPublicRsvpData = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin, currentMember } = await import("./session.server");
  const now = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const [me, { data: matches }] = await Promise.all([
    currentMember(),
    supabaseAdmin
      .from("matches")
      .select("id,title,starts_at,location,max_players,attendance(user_id,response,created_at)")
      .gte("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(1),
  ]);
  const match = matches?.[0] ?? null;
  const ids = match?.attendance.map((a) => a.user_id) ?? [];
  const { data: names } = ids.length
    ? await supabaseAdmin.from("users").select("id,full_name").in("id", ids)
    : { data: [] as { id: string; full_name: string }[] };
  return {
    me: me && me.status === "approved" ? { id: me.id, full_name: me.full_name } : null,
    pending: !!me && me.status !== "approved",
    match: match
      ? {
          id: match.id,
          title: match.title,
          starts_at: match.starts_at,
          location: match.location,
          max_players: match.max_players,
          attendance: match.attendance
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map((a) => ({
              user_id: a.user_id,
              response: a.response,
              name: names?.find((n) => n.id === a.user_id)?.full_name ?? "",
            })),
        }
      : null,
  };
});
export type AuditLogEntry = {
  id: string;
  actor_id: string;
  action: string;
  target_user_id: string | null;
  detail: Json | null;
  created_at: string;
};
export const getAuditLog = createServerFn({ method: "GET" }).handler(async () => {
  const { requireMember, supabaseAdmin } = await import("./session.server");
  const me = await requireMember();
  if (me.role !== "admin") throw new Error("این کار فقط برای مدیر تیم است.");
  const { data, error } = await supabaseAdmin
    .from("admin_audit_log")
    .select("id,actor_id,action,target_user_id,detail,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("ثبت کارهای مدیر دریافت نشد.");
  return (data ?? []) as AuditLogEntry[];
});
export const getTimers = createServerFn({ method: "GET" }).handler(async () => {
  const { requireMember, supabaseAdmin } = await import("./session.server");
  const me = await requireMember();
  const [timers, ctrl] = await Promise.all([
    supabaseAdmin.from("match_timers").select("id,name,state,version,created_at").order("created_at").limit(10),
    supabaseAdmin.from("timer_controllers").select("user_id").limit(300),
  ]);
  if (timers.error || ctrl.error) throw new Error("تایمرها دریافت نشد.");
  const controllers = (ctrl.data ?? []).map((c) => c.user_id);
  return {
    serverNow: Date.now(),
    canControl: me.role === "admin" || controllers.includes(me.id),
    controllers,
    // Normalise stored state: an old/corrupt row must never crash the
    // timer page or the leaderboard (missing/non-array history, teams,
    // undo or goals).
    timers: (timers.data ?? []).map((t) => ({ ...t, state: normalizeTimerState(t.state) })),
  };
});
export const timerCommand = createServerFn({ method: "POST" })
  .inputValidator(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("create"), name: z.string().trim().min(1).max(40) }),
      z.object({ kind: z.literal("delete"), id: id }),
      z.object({ kind: z.literal("deleteSession"), id: id }),
      z.object({ kind: z.literal("op"), id: id, op: timerOpSchema }),
    ]),
  )
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    // Admin-only full session delete: removes the timer row, so every goal
    // and match result recorded in that session is gone with it and can
    // never pollute the leaderboard or Futsal Pass stats.
    if (data.kind === "deleteSession") {
      if (me.role !== "admin") throw new Error("فقط مدیر تیم می‌تواند تایمر را کاملاً حذف کند.");
      const { error } = await supabaseAdmin.from("match_timers").delete().eq("id", data.id);
      if (error) throw new Error("تایمر حذف نشد.");
      try {
        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: me.id,
          action: "timerSession.deleted",
          target_user_id: null,
          detail: { timer_id: data.id },
        });
      } catch {
        // Audit logging is best-effort only.
      }
      return true;
    }
    if (data.kind === "delete") {
      // Same rule as deleteSession: only an admin may remove a whole timer
      // with all its goals and results. A timer controller cannot.
      if (me.role !== "admin") throw new Error("فقط مدیر تیم می‌تواند تایمر را حذف کند.");
      const { error } = await supabaseAdmin.from("match_timers").delete().eq("id", data.id);
      if (error) throw new Error("تایمر حذف نشد.");
      try {
        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: me.id,
          action: "timer.deleted",
          target_user_id: null,
          detail: { timer_id: data.id },
        });
      } catch {
        // Audit logging is best-effort only.
      }
      return true;
    }
    if (me.role !== "admin") {
      const { data: c, error } = await supabaseAdmin
        .from("timer_controllers")
        .select("user_id")
        .eq("user_id", me.id)
        .maybeSingle();
      if (error) throw new Error("مجوز کنترل تایمر بررسی نشد.");
      if (!c) throw new Error("فقط مدیر یا کنترل‌کننده تایمر می‌تواند این کار را انجام دهد.");
    }
    if (data.kind === "create") {
      const { data: timer, error } = await supabaseAdmin
        .from("match_timers")
        .insert({ name: data.name, state: emptyTimer() as never, created_by: me.id })
        .select("id")
        .single();
      if (error || !timer) throw new Error("تایمر ساخته نشد.");
      return timer.id;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: row, error } = await supabaseAdmin
        .from("match_timers")
        .select("state,version")
        .eq("id", data.id)
        .maybeSingle();
      if (error) throw new Error("وضعیت تایمر دریافت نشد.");
      if (!row) throw new Error("تایمر پیدا نشد.");
      if (data.op.op === "goal") {
        const { data: u, error: userError } = await supabaseAdmin
          .from("users")
          .select("status")
          .eq("id", data.op.goal.userId)
          .maybeSingle();
        if (userError) throw new Error("وضعیت بازیکن بررسی نشد.");
        if (u?.status !== "approved") throw new Error("عضو تاییدشده را انتخاب کن.");
      }
      let next: TimerState;
      try {
        // Actor identity comes from the server session (requireMember),
        // never from the client payload — a fake name cannot be sent.
        next = applyOp(normalizeTimerState(row.state), data.op, Date.now(), {
          id: me.id,
          name: me.full_name,
        });
      } catch {
        throw new Error("این کار با وضعیت فعلی بازی ممکن نیست.");
      }
      const { data: saved, error: saveError } = await supabaseAdmin
        .from("match_timers")
        .update({ state: next as never, version: row.version + 1, updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("version", row.version)
        .select("id");
      if (saveError) throw new Error("تغییر تایمر ذخیره نشد.");
      if (saved?.length) return true;
    }
    throw new Error("هم‌زمان تغییر کرد؛ دوباره امتحان کن.");
  });
