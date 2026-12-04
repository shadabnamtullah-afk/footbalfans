import { useSession } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Member } from "./rules";
export function sessionConfig() {
  const password = process.env["TEAM_SESSION_SECRET"];
  if (!password) throw new Error("تنظیمات ورود آماده نیست.");
  return {
    password,
    name: "footballfans-session",
    maxAge: 60 * 60 * 24 * 90,
    cookie: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env["NODE_ENV"] === "production",
      path: "/",
    },
  };
}
export async function session() {
  return useSession<{ userId: string; version: number }>(sessionConfig());
}
export async function currentMember(): Promise<Member | null> {
  const s = await session();
  if (!s.data.userId) return null;
  const { data, error } = await supabaseAdmin
    .from("users")
    .select(
      "id,full_name,whatsapp_number,avatar_url,position,jersey_number,status,session_version,created_at,user_roles(role)",
    )
    .eq("id", s.data.userId)
    .single();
  if (error || !data || data.session_version !== s.data.version) {
    await s.clear();
    return null;
  }
  return { ...data, role: data.user_roles?.role ?? "member" };
}
export async function requireMember(admin = false) {
  const u = await currentMember();
  if (!u || u.status !== "approved") throw new Error("برای ادامه، عضویت شما باید تایید شود.");
  if (admin && u.role !== "admin") throw new Error("این کار فقط برای مدیر تیم است.");
  return u;
}
export async function pinDigest(pin: string) {
  const pepper = process.env["TEAM_PIN_PEPPER"];
  if (!pepper) throw new Error("تنظیمات ورود آماده نیست.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const result = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(result))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export { supabaseAdmin };
