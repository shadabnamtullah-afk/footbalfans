import { z } from "zod";
export const TEAM_NAME = "Footballfans";
export const digits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
export const normalizePhone = (value: string) => {
  const n = digits(value).replace(/[\s()+-]/g, "");
  return n.startsWith("00") ? n.slice(2) : n.startsWith("09") ? `98${n.slice(1)}` : n;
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
export const fa = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
export const money = (n: number) => `${fa(n)} تومان`;
export const dateFa = (d: string, full = false) =>
  new Intl.DateTimeFormat("fa-IR", {
    day: "numeric",
    month: "long",
    ...(full ? { weekday: "long" as const } : {}),
    timeZone: "Asia/Tehran",
  }).format(new Date(d));
export const timeFa = (d: string) =>
  new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tehran",
  }).format(new Date(d));
export const balanceOf = (rows: { kind: string; amount: number }[]) =>
  rows.reduce((total, t) => total + (t.kind === "income" ? t.amount : -t.amount), 0);
