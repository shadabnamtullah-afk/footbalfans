import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authSchema, pinSchema, type Member } from "./rules";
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
  const results = await Promise.all([
    membersQuery,
    supabaseAdmin
      .from("matches")
      .select("*,attendance(user_id,response,created_at)")
      .order("starts_at", { ascending: false })
      .limit(200),
    supabaseAdmin
      .from("transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(500),
    supabaseAdmin.from("tasks").select("*").order("due_date").limit(300),
    supabaseAdmin
      .from("posts")
      .select("*,likes(user_id)")
      .order("created_at", { ascending: false })
      .limit(100),
    supabaseAdmin.from("messages").select("*").order("created_at", { ascending: false }).limit(100),
    supabaseAdmin.rpc("team_summary"),
  ]);
  for (const r of results)
    if (r.error) throw new Error("اطلاعات تیم دریافت نشد. دوباره امتحان کن.");
  const [members, matches, transactions, tasks, posts, messages, summary] = results;
  const memberRows: Member[] = (members?.data ?? []).map((u) => ({
    ...u,
    role: u.user_roles?.role ?? "member",
  }));
  if (me.role === "admin") {
    const phones = await supabaseAdmin.from("users").select("id,whatsapp_number").limit(300);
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
  if (avatarPaths.length) {
    const { data: urls } = await supabaseAdmin.storage
      .from("team-images")
      .createSignedUrls(avatarPaths, 3600);
    for (const m of [me, ...memberRows]) {
      m.avatar_path = m.avatar_url;
      m.avatar_url = urls?.find((u) => u.path === m.avatar_path)?.signedUrl ?? null;
    }
  } else me.avatar_path = null;
  const postRows = await Promise.all(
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
  return {
    me,
    members: memberRows,
    matches: matches?.data ?? [],
    transactions: transactions?.data ?? [],
    tasks: tasks?.data ?? [],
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
  const { supabaseAdmin } = await import("./session.server");
  const now = new Date().toISOString();

  const [membersRes, matchesRes] = await Promise.all([
    supabaseAdmin
      .from("users")
      .select("id, full_name, avatar_url, position, jersey_number")
      .eq("status", "approved")
      .order("full_name", { ascending: true }),
    supabaseAdmin
      .from("matches")
      .select("*, attendance(user_id, response)")
      .gte("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(1),
  ]);

  return {
    members: membersRes.data ?? [],
    nextMatch: matchesRes.data?.[0] ?? null,
  };
});

export const submitPublicRsvp = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      userId: id,
      matchId: id,
      response: z.enum(["in", "out"]),
    })
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("./session.server");
    const { error } = await supabaseAdmin.rpc("team_rsvp", {
      p_user: data.userId,
      p_match: data.matchId,
      p_response: data.response,
    });
    if (error) throw new Error("خطا در ثبت رای، دوباره امتحان کنید.");
    return { success: true };
  });

