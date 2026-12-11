// Futsal Pass — server data. Same auth pattern as the rest of the team app:
// custom phone+PIN session (session.server) + service-role Supabase client.
// No auth.uid() is assumed anywhere: every function goes through requireMember().
// All new columns/tables are optional here: until the Lovable migration is
// applied, reads fall back to defaults and writes throw a clear FA message.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { topScorers, type GameRecord } from "./timer";
import { berlinDateKey } from "./rules";
import type { Member } from "./rules";

export type FutsalPosition = "goalkeeper" | "defender" | "winger" | "pivot";
export type PreferredFoot = "right" | "left" | "both";
export const FUTSAL_POSITIONS: FutsalPosition[] = ["goalkeeper", "defender", "winger", "pivot"];
export const PREFERRED_FEET: PreferredFoot[] = ["right", "left", "both"];
export const STRENGTH_KEYS = [
  "teamwork",
  "shooting",
  "passing",
  "dribbling",
  "defense",
  "speed",
  "stamina",
] as const;
export type StrengthKey = (typeof STRENGTH_KEYS)[number];

export const STRENGTH_COLORS: Record<StrengthKey, string> = {
  teamwork: "#34D399",
  shooting: "#38BDF8",
  passing: "#A78BFA",
  dribbling: "#FBBF24",
  defense: "#FB923C",
  speed: "#F472B6",
  stamina: "#22D3EE",
};

// Persian position stored on users.position -> futsal position fallback.
export function futsalPositionFromLegacy(position: string): FutsalPosition {
  if (position === "دروازه‌بان") return "goalkeeper";
  if (position === "مدافع") return "defender";
  if (position === "مهاجم") return "pivot";
  return "winger";
}

export type FormResult = "W" | "D" | "L";
export type PassEndorsement = { skill: StrengthKey; count: number; mine: boolean };
export type FutsalPassData = {
  meId: string;
  player: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    avatar_path: string | null;
    position: string;
    jersey_number: number | null;
    futsal_position: FutsalPosition;
    preferred_foot: PreferredFoot;
    selected_strengths: StrengthKey[];
  };
  goals: number;
  matches: number;
  goalsPerMatch: string;
  form: { results: FormResult[]; wins: number; draws: number; losses: number; goalsLast5: number };
  endorsements: PassEndorsement[];
  totalEndorsements: number;
};

// Public guest view (WhatsApp share link, no login). Whitelist only: card
// display data. Never phone/PIN/admin/member internals, avatar storage path,
// or anything actionable — guests are read-only.
export type PublicFutsalPassData = {
  player: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    isCutout: boolean;
    jersey_number: number | null;
    futsal_position: FutsalPosition;
    preferred_foot: PreferredFoot;
    selected_strengths: StrengthKey[];
  };
  goals: number;
  matches: number;
  goalsPerMatch: string;
  form: { results: FormResult[]; wins: number; draws: number; losses: number; goalsLast5: number };
  endorsements: { skill: StrengthKey; count: number }[];
  totalEndorsements: number;
};

export function toPublicPassData(data: FutsalPassData): PublicFutsalPassData {
  return {
    player: {
      id: data.player.id,
      full_name: data.player.full_name,
      avatar_url: data.player.avatar_url,
      isCutout: !!data.player.avatar_path && /\.png$/i.test(data.player.avatar_path),
      jersey_number: data.player.jersey_number,
      futsal_position: data.player.futsal_position,
      preferred_foot: data.player.preferred_foot,
      selected_strengths: data.player.selected_strengths,
    },
    goals: data.goals,
    matches: data.matches,
    goalsPerMatch: data.goalsPerMatch,
    form: data.form,
    endorsements: data.endorsements.map((e) => ({ skill: e.skill, count: e.count })),
    totalEndorsements: data.totalEndorsements,
  };
}

const LOVABLE_MSG =
  "این بخش هنوز در پایگاه داده فعال نشده است؛ از Lovable بخواه مهاجرت Futsal Pass را اعمال کند.";
const isMissingColumn = (e: unknown) =>
  e instanceof Error && /column|does not exist|PGRST204|42703/i.test(e.message);

async function signedAvatarUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { supabaseAdmin } = await import("./session.server");
  // Pass photos live in the player-avatars bucket; older profile photos in team-images.
  for (const bucket of ["player-avatars", "team-images"]) {
    const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, 3600);
    if (data?.signedUrl) return data.signedUrl;
  }
  return null;
}

// Shared loader. me=null is the public guest path: approved players only,
// and the caller must whitelist the result (toPublicPassData) before return.
async function loadFutsalPass(
  playerId: string,
  me: { id: string; role: string } | null,
): Promise<FutsalPassData> {
    const { supabaseAdmin } = await import("./session.server");
    const data = { playerId };
    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("id,full_name,avatar_url,position,jersey_number,status")
      .eq("id", data.playerId)
      .maybeSingle();
    if (error || !user) throw new Error("بازیکن پیدا نشد.");
    if (user.status !== "approved" && me?.id !== user.id && me?.role !== "admin")
      throw new Error("بازیکن پیدا نشد.");

    // New pass columns — missing until the Lovable migration runs.
    let futsal_position: FutsalPosition | null = null;
    let preferred_foot: PreferredFoot | null = null;
    let selected_strengths: string[] | null = null;
    try {
      const { data: passCols, error: passError } = await supabaseAdmin
        .from("users")
        .select("futsal_position,preferred_foot,selected_strengths")
        .eq("id", data.playerId)
        .maybeSingle();
      if (passError) throw passError;
      futsal_position = (passCols?.futsal_position as FutsalPosition | null) ?? null;
      preferred_foot = (passCols?.preferred_foot as PreferredFoot | null) ?? null;
      selected_strengths = (passCols?.selected_strengths as string[] | null) ?? null;
    } catch {
      futsal_position = null;
      preferred_foot = null;
      selected_strengths = null;
    }
    const strengths = (selected_strengths ?? ["teamwork"]).filter((s): s is StrengthKey =>
      (STRENGTH_KEYS as readonly string[]).includes(s),
    );
    const chosenStrengths = strengths.length ? strengths : (["teamwork"] as StrengthKey[]);

    // Endorsements — missing until the migration runs.
    let endorsements: PassEndorsement[] = chosenStrengths.map((skill) => ({
      skill,
      count: 0,
      mine: false,
    }));
    let totalEndorsements = 0;
    try {
      const { data: rows, error: endError } = await supabaseAdmin
        .from("player_endorsements")
        .select("skill_key,voter_id")
        .eq("player_id", data.playerId);
      if (endError) throw endError;
      const bySkill = new Map<string, { count: number; mine: boolean }>();
      for (const row of rows ?? []) {
        const cur = bySkill.get(row.skill_key) ?? { count: 0, mine: false };
        cur.count += 1;
        if (me && row.voter_id === me.id) cur.mine = true;
        bySkill.set(row.skill_key, cur);
      }
      endorsements = chosenStrengths.map((skill) => ({
        skill,
        count: bySkill.get(skill)?.count ?? 0,
        mine: bySkill.get(skill)?.mine ?? false,
      }));
      totalEndorsements = rows?.length ?? 0;
    } catch {
      // Table not created yet — keep zero counts.
    }

    // Stats, synced with existing records. Matches: team_summary (all past
    // matches, capacity-aware). Goals: timer records (today's timers only —
    // history resets on newDay, same limitation as the leaderboard).
    let matches = 0;
    try {
      const { data: summary } = await supabaseAdmin.rpc("team_summary");
      const stats = (summary as { stats?: { id: string; games: number }[] } | null)?.stats ?? [];
      matches = stats.find((s) => s.id === data.playerId)?.games ?? 0;
    } catch {
      matches = 0;
    }
    let goals = 0;
    let formGames: { result: FormResult; goals: number }[] = [];
    try {
      const { data: timers } = await supabaseAdmin
        .from("match_timers")
        .select("state,created_at")
        .order("created_at", { ascending: false })
        .limit(10);
      // Only today's timers count (Berlin date). A row without a usable
      // created_at is treated as today, so real today's data is never lost.
      const todayKey = berlinDateKey(Date.now());
      const todayTimers = (timers ?? []).filter((t) => {
        const created = (t as { created_at?: string | null }).created_at;
        return (
          !created ||
          Number.isNaN(Date.parse(created)) ||
          berlinDateKey(created) === todayKey
        );
      });
      const records: GameRecord[] = [];
      for (const t of todayTimers) {
        const state = t.state as { history?: GameRecord[]; goals?: { userId: string; team: string }[]; testMode?: boolean } | null;
        if (state?.testMode) continue; // Test-mode timers never count for stats.
        // Records carry their own testMode flag: a game recorded in test
        // mode stays test even if test mode was switched off afterwards.
        records.push(...(state?.history ?? []).filter((r) => !r.testMode));
      }
      // Goals across all stored timer games (history + today's live games).
      for (const t of todayTimers) {
        const state = t.state as { history?: GameRecord[]; goals?: { userId: string; team: string }[]; testMode?: boolean } | null;
        if (!state || state.testMode) continue; // Test-mode timers never count for stats.
        goals += topScorers(state as never).find((s) => s.userId === data.playerId)?.goals ?? 0;
      }
      // Recent form: only games where this player scored are attributable to
      // them (teams are stored by name, not by roster). Last 5, newest first.
      const scored: { result: FormResult; goals: number }[] = [];
      for (let i = records.length - 1; i >= 0 && scored.length < 5; i--) {
        const rec = records[i]!;
        const mine = rec.goals.filter((g) => g.userId === data.playerId);
        if (!mine.length) continue;
        const team = mine[0]!.team;
        scored.push({
          result: rec.winner === "DRAW" ? "D" : rec.winner === team ? "W" : "L",
          goals: mine.length,
        });
      }
      formGames = scored.reverse();
    } catch {
      goals = 0;
      formGames = [];
    }
    const wins = formGames.filter((g) => g.result === "W").length;
    const draws = formGames.filter((g) => g.result === "D").length;
    const losses = formGames.filter((g) => g.result === "L").length;
    const goalsLast5 = formGames.reduce((n, g) => n + g.goals, 0);

    const avatar_path = user.avatar_url;
    return {
      meId: me?.id ?? "",
      player: {
        id: user.id,
        full_name: user.full_name,
        avatar_url: await signedAvatarUrl(avatar_path),
        avatar_path,
        position: user.position,
        jersey_number: user.jersey_number,
        futsal_position: futsal_position ?? futsalPositionFromLegacy(user.position),
        preferred_foot: preferred_foot ?? "right",
        selected_strengths: chosenStrengths,
      },
      goals,
      matches,
      goalsPerMatch: matches > 0 ? (goals / matches).toFixed(2) : "0.00",
      form: { results: formGames.map((g) => g.result), wins, draws, losses, goalsLast5 },
      endorsements,
      totalEndorsements,
    };
}

export const getFutsalPass = createServerFn({ method: "GET" })
  .inputValidator(z.object({ playerId: z.string().uuid() }))
  .handler(async ({ data }): Promise<FutsalPassData> => {
    const { requireMember } = await import("./session.server");
    const me = await requireMember();
    return loadFutsalPass(data.playerId, me);
  });

// Abuse sanity for the public endpoint: soft per-player cap per minute
// (per server instance). Normal sharing never comes close.
const publicHits = new Map<string, { windowStart: number; count: number }>();
function publicRateOk(playerId: string): boolean {
  const now = Date.now();
  const cur = publicHits.get(playerId);
  if (!cur || now - cur.windowStart > 60_000) {
    publicHits.set(playerId, { windowStart: now, count: 1 });
    return true;
  }
  cur.count += 1;
  return cur.count <= 120;
}

// Public guest pass: no login, read-only, whitelisted display data only.
export const getPublicFutsalPass = createServerFn({ method: "GET" })
  .inputValidator(z.object({ playerId: z.string().uuid() }))
  .handler(async ({ data }): Promise<PublicFutsalPassData> => {
    if (!publicRateOk(data.playerId)) throw new Error("کمی صبر کن و دوباره امتحان کن.");
    return toPublicPassData(await loadFutsalPass(data.playerId, null));
  });

export const updateFutsalPass = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      jersey_number: z.number().int().min(1).max(99),
      futsal_position: z.enum(FUTSAL_POSITIONS),
      preferred_foot: z.enum(PREFERRED_FEET),
      selected_strengths: z.array(z.enum(STRENGTH_KEYS)).min(1).max(4),
      avatar_url: z.string().max(300).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    if (data.avatar_url && !isOwnAvatarPath(data.avatar_url, me.id))
      throw new Error("عکس پروفایل معتبر نیست.");
    // Remember the previous photo so it can be removed from storage after a
    // successful save (otherwise every photo change leaves a file behind).
    let oldAvatarPath: string | null = null;
    if (data.avatar_url) {
      const { data: cur } = await supabaseAdmin
        .from("users")
        .select("avatar_url")
        .eq("id", me.id)
        .maybeSingle();
      oldAvatarPath = (cur?.avatar_url as string | null) ?? null;
    }
    try {
      const { error } = await supabaseAdmin
        .from("users")
        .update({
          jersey_number: data.jersey_number,
          futsal_position: data.futsal_position,
          preferred_foot: data.preferred_foot,
          selected_strengths: data.selected_strengths,
          ...(data.avatar_url !== null ? { avatar_url: data.avatar_url } : {}),
        })
        .eq("id", me.id);
      if (error) throw error;
    } catch (e) {
      if (isMissingColumn(e)) throw new Error(LOVABLE_MSG);
      throw new Error("ذخیره نشد؛ اطلاعات را بررسی و دوباره امتحان کن.");
    }
    // Best-effort cleanup of the replaced photo: only the member's own path
    // in the pass bucket, never the photo that was just saved. A failure
    // here must not fail the save. Older team-images photos are left alone.
    if (
      oldAvatarPath &&
      data.avatar_url &&
      oldAvatarPath !== data.avatar_url &&
      isOwnAvatarPath(oldAvatarPath, me.id)
    ) {
      try {
        await supabaseAdmin.storage.from("player-avatars").remove([oldAvatarPath]);
      } catch {
        // Orphan cleanup only; ignore.
      }
    }
    return true;
  });

// An avatar storage path is the member's own only under their id folder,
// with no parent-directory tricks.
function isOwnAvatarPath(path: string, memberId: string): boolean {
  return path.startsWith(`${memberId}/`) && !path.includes("..") && !path.includes("\\");
}

// Delete an uploaded-but-unsaved pass photo (edit drawer cancelled or the
// photo was replaced before saving) so it does not stay orphaned in the
// bucket. Only the authenticated member's own path, and never the photo
// currently saved on their profile.
export const deletePassUpload = createServerFn({ method: "POST" })
  .inputValidator(z.object({ path: z.string().max(300) }))
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    if (!isOwnAvatarPath(data.path, me.id)) return false;
    const { data: cur } = await supabaseAdmin
      .from("users")
      .select("avatar_url")
      .eq("id", me.id)
      .maybeSingle();
    if (cur?.avatar_url === data.path) return false;
    try {
      await supabaseAdmin.storage.from("player-avatars").remove([data.path]);
    } catch {
      return false;
    }
    return true;
  });

export const toggleEndorsement = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({ playerId: z.string().uuid(), skillKey: z.enum(STRENGTH_KEYS) }),
  )
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    if (data.playerId === me.id) throw new Error("نمی‌توانی مهارت خودت را تایید کنی.");
    try {
      const { data: existing, error: readError } = await supabaseAdmin
        .from("player_endorsements")
        .select("id")
        .eq("voter_id", me.id)
        .eq("player_id", data.playerId)
        .eq("skill_key", data.skillKey)
        .maybeSingle();
      if (readError) throw readError;
      if (existing) {
        const { error } = await supabaseAdmin
          .from("player_endorsements")
          .delete()
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabaseAdmin.from("player_endorsements").insert({
          voter_id: me.id,
          player_id: data.playerId,
          skill_key: data.skillKey,
        });
        if (error) throw error;
      }
      const { count, error: countError } = await supabaseAdmin
        .from("player_endorsements")
        .select("id", { count: "exact", head: true })
        .eq("player_id", data.playerId)
        .eq("skill_key", data.skillKey);
      if (countError) throw countError;
      return { endorsed: !existing, count: count ?? 0 };
    } catch (e) {
      if (e instanceof Error && e.message === "نمی‌توانی مهارت خودت را تایید کنی.") throw e;
      if (isMissingColumn(e)) throw new Error(LOVABLE_MSG);
      throw new Error("تایید مهارت ذخیره نشد.");
    }
  });

export const getPassUploadUrl = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      type: z.enum(["image/jpeg", "image/png", "image/webp"]),
      size: z.number().positive().max(8 * 1024 * 1024),
    }),
  )
  .handler(async ({ data }) => {
    const { requireMember, supabaseAdmin } = await import("./session.server");
    const me = await requireMember();
    const ext = data.type === "image/png" ? "png" : data.type === "image/webp" ? "webp" : "jpg";
    const path = `${me.id}/${crypto.randomUUID()}.${ext}`;
    const { data: upload, error } = await supabaseAdmin.storage
      .from("player-avatars")
      .createSignedUploadUrl(path);
    if (error || !upload) throw new Error("بارگذاری عکس آماده نشد؛ باکت عکس هنوز ساخته نشده است.");
    return { path, url: upload.signedUrl };
  });

export type { Member };
