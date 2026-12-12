import { z } from "zod";
import { getLang } from "./i18n";
export const TEAM_NAME = "Footballfans";
export const digits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
// Any country code is accepted and stored as plain international digits
// (e.g. +49..., 0049... or a German local 015... all become 4915...).
// Existing stored numbers are already in that form, so they keep working.
export const normalizePhone = (value: string) => {
  const n = digits(value).replace(/[\s()+-]/g, "");
  const intl = n.startsWith("00") ? n.slice(2) : n;
  // German local mobile (015x/016x/017x) -> +49 without the trunk 0.
  if (/^01[5-7]/.test(intl)) return `49${intl.slice(1)}`;
  // Written as +49 (0)15... -> drop the trunk 0 after the country code.
  if (/^4901[5-7]/.test(intl)) return `49${intl.slice(3)}`;
  return intl;
};
export const pinSchema = z
  .string()
  .transform(digits)
  .pipe(z.string().regex(/^\d{4}$/, "رمز باید دقیقاً ۴ رقم باشد."));
export const authSchema = z
  .object({
    phone: z
      .string()
      .transform(normalizePhone)
      .pipe(z.string().regex(/^[1-9]\d{7,14}$/, "شماره واتساپ را همراه کد کشور وارد کن.")),
    pin: pinSchema,
    name: z.string().trim().max(80).default(""),
    register: z.boolean(),
  })
  .refine((v) => !v.register || v.name.length >= 2, {
    message: "نام و نام خانوادگی را وارد کن.",
    path: ["name"],
  });
export type Member = {
  id: string;
  full_name: string;
  whatsapp_number?: string;
  avatar_url: string | null;
  avatar_path?: string | null;
  position: string;
  jersey_number: number | null;
  // Futsal Pass fields (added by the Lovable migration; optional until then).
  futsal_position?: string | null;
  preferred_foot?: string | null;
  selected_strengths?: string[] | null;
  status: string;
  role: string;
  session_version?: number;
  created_at?: string;
};
export type Attendee = { user_id: string; response: string; created_at: string };
export type Match = {
  id: string;
  title: string;
  starts_at: string;
  location: string;
  max_players: number;
  cost: number;
  attendance: Attendee[];
};
export function roster(match: Match) {
  const ordered = match.attendance
    .filter((a) => a.response === "in")
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.user_id.localeCompare(b.user_id));
  return {
    players: ordered.slice(0, match.max_players),
    waitlist: ordered.slice(match.max_players),
    remaining: Math.max(0, match.max_players - ordered.length),
  };
}
export const canAccess = (member: Pick<Member, "status"> | null) => member?.status === "approved";
export const initialMembership = (first: boolean) => ({
  role: first ? "admin" : "member",
  status: first ? "approved" : "pending",
});
export const canEditBudget = (member: Pick<Member, "status" | "role">) =>
  canAccess(member) && member.role === "admin";
export const canCompleteTask = (member: Pick<Member, "id" | "status">, ownerId: string) =>
  canAccess(member) && member.id === ownerId;
export const TIME_ZONE = "Europe/Berlin";
const locale = () => (getLang() === "de" ? "de-DE" : "fa-IR-u-ca-gregory");
export const fa = (n: number) => new Intl.NumberFormat(locale()).format(n);
export const money = (n: number) => `${fa(n)} €`;
export const dateFa = (d: string, full = false) =>
  new Intl.DateTimeFormat(locale(), {
    day: "numeric",
    month: "long",
    ...(full ? { weekday: "long" as const } : {}),
    calendar: "gregory",
    timeZone: TIME_ZONE,
  }).format(new Date(d));
export const timeFa = (d: string) =>
  new Intl.DateTimeFormat(locale(), {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TIME_ZONE,
  }).format(new Date(d));
export const balanceOf = (rows: { kind: string; amount: number }[]) =>
  rows.reduce((total, t) => total + (t.kind === "income" ? t.amount : -t.amount), 0);
const berlinParts = (ms: number) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return p as Record<string, string>;
};
/** "YYYY-MM-DD" wall-date of an instant in Berlin (TIME_ZONE). */
export function berlinDateKey(value: string | number): string {
  const p = berlinParts(new Date(value).getTime());
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}
/** ISO instant -> "YYYY-MM-DDTHH:mm" wall time in Berlin (for datetime-local inputs). */
export function isoToBerlinLocal(iso: string) {
  const p = berlinParts(new Date(iso).getTime());
  return `${p["year"]}-${p["month"]}-${p["day"]}T${p["hour"]}:${p["minute"]}`;
}
/** Berlin wall time "YYYY-MM-DDTHH:mm" -> ISO instant, independent of the device timezone. */
export function berlinLocalToIso(local: string) {
  const [d, t] = local.split("T");
  const [y, mo, da] = (d ?? "").split("-").map(Number);
  const [h, mi] = (t ?? "00:00").split(":").map(Number);
  const wall = Date.UTC(y!, mo! - 1, da!, h!, mi!);
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const p = berlinParts(guess);
    const asUtc = Date.UTC(+p["year"]!, +p["month"]! - 1, +p["day"]!, +p["hour"]!, +p["minute"]!);
    guess = guess - (asUtc - wall);
  }
  return new Date(guess).toISOString();
}
export const dayNum = (d: string) =>
  new Intl.DateTimeFormat(locale(), { day: "numeric", timeZone: TIME_ZONE }).format(new Date(d));
export const monthName = (d: string) =>
  new Intl.DateTimeFormat(locale(), { month: "long", timeZone: TIME_ZONE }).format(new Date(d));
