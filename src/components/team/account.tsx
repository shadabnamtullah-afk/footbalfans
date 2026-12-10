import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  Phone,
  Check,
  X,
  UserRound,
  LogOut,
  Pencil,
  LockKeyhole,
  Wallet,
  ClipboardList,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions } from "@/lib/team/queries";
import { getAuditLog, signOut, type AuditLogEntry } from "@/lib/team/functions";
import { fa, dateFa, money, normalizePhone, timeFa } from "@/lib/team/rules";
import { useT } from "@/lib/team/i18n";
import {
  Heading,
  Avatar,
  Modal,
  Field,
  useAction,
  ActionError,
  SaveButton,
  UploadField,
  Empty,
} from "./shared";
export function ProfilePage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const action = useAction();
  const [pinOpen, setPinOpen] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(data.me.avatar_path ?? null);
  const [saved, setSaved] = useState(false);
  const qc = useQueryClient();
  const nav = useNavigate();
  const stats = data.summary.stats.find((s) => s.id === data.me.id);
  const payments = data.transactions.filter(
    (t) => t.member_id === data.me.id && t.kind === "income",
  );
  async function logout() {
    await qc.cancelQueries();
    qc.clear();
    await signOut();
    await nav({ to: "/", replace: true });
  }
  return (
    <>
      <Heading title={t("پروفایل من", "Mein Profil")} subtitle={t("حساب خودت، آمار خودت، جای خودت در تیم.", "Dein Konto, deine Statistik, dein Platz im Team.")} />
      <div className="profile-grid">
        <div>
          <div className="panel profile-identity">
            <Avatar large member={data.me} />
            <h2>{data.me.full_name}</h2>
            <p>
              {t(data.me.position, ({ "بازیکن": "Spieler", "دروازه‌بان": "Torwart", "مدافع": "Verteidiger", "مهاجم": "Stürmer" } as Record<string, string>)[data.me.position] ?? data.me.position)}{" "}
              {data.me.jersey_number !== null ? `· ${t("شماره", "Nr.")} ${fa(data.me.jersey_number)}` : ""}
            </p>
            <div className="mt-4">
              <span className="tag">
                <ShieldCheck size={12} />
                {data.me.role === "admin" ? t("مدیر تیم", "Teamadmin") : t("عضو تاییدشده", "Bestätigtes Mitglied")}
              </span>
            </div>
            <div className="profile-stats">
              <div>
                <strong>{fa(stats?.games ?? 0)}</strong>
                <small>{t("بازی حاضر", "Teilnahmen")}</small>
              </div>
              <div>
                <strong>
                  {fa(
                    data.summary.past_matches
                      ? Math.round(((stats?.games ?? 0) / data.summary.past_matches) * 100)
                      : 0,
                  )}
                  ٪
                </strong>
                <small>{t("نرخ حاضری", "Teilnahmequote")}</small>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button variant="outline" asChild>
                <Link to="/leaderboard">{t("جدول حاضری", "Teilnahmerangliste")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/tasks">{t("کارهای من", "Meine Aufgaben")}</Link>
              </Button>
              {data.me.role === "admin" && (
                <Button variant="outline" asChild>
                  <Link to="/admin">
                    <ShieldCheck />
                    {t("پنل مدیریت", "Admin-Bereich")}
                  </Link>
                </Button>
              )}
            </div>
            <Button className="mt-6" variant="ghost" onClick={logout}>
              <LogOut />
              {t("خروج از حساب", "Abmelden")}
            </Button>
          </div>
        </div>
        <div className="panel profile-form">
          <div className="section-heading">
            <h2>
              <UserRound />
              {t("اطلاعات من", "Meine Angaben")}
            </h2>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaved(false);
              const f = new FormData(e.currentTarget);
              await action
                .mutateAsync({
                  action: "profile",
                  full_name: String(f.get("name")),
                  position: String(f.get("position")) as
                    "بازیکن" | "دروازه‌بان" | "مدافع" | "مهاجم",
                  jersey_number: String(f.get("jersey")) === "" ? null : Number(f.get("jersey")),
                  avatar_url: avatar,
                })
                .then(() => setSaved(true))
                .catch(() => {});
            }}
          >
            <div className="form-grid">
              <Field label={t("نام و نام خانوادگی", "Vor- und Nachname")} className="wide">
                <input
                  name="name"
                  aria-label={t("نام و نام خانوادگی", "Vor- und Nachname")}
                  defaultValue={data.me.full_name}
                  required
                  minLength={2}
                  maxLength={80}
                />
              </Field>
              <Field
                label={t("شماره واتساپ", "WhatsApp-Nummer")}
                className="wide"
                help={t("شماره واتساپ، شناسه ثابت حساب شماست.", "Deine WhatsApp-Nummer ist die feste Kennung deines Kontos.")}
              >
                <input
                  dir="ltr"
                  value={`+${data.me.whatsapp_number ?? ""}`}
                  readOnly
                  aria-label={t("شماره واتساپ", "WhatsApp-Nummer")}
                />
              </Field>
              <Field label={t("پست مورد علاقه", "Bevorzugte Position")}>
                <select name="position" aria-label={t("پست مورد علاقه", "Bevorzugte Position")} defaultValue={data.me.position}>
                  {["بازیکن", "دروازه‌بان", "مدافع", "مهاجم"].map((p) => (
                    <option key={p} value={p}>{t(p, ({ "بازیکن": "Spieler", "دروازه‌بان": "Torwart", "مدافع": "Verteidiger", "مهاجم": "Stürmer" } as Record<string, string>)[p] ?? p)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("شماره پیراهن", "Trikotnummer")}>
                <input
                  name="jersey"
                  aria-label={t("شماره پیراهن", "Trikotnummer")}
                  type="number"
                  min={0}
                  max={99}
                  defaultValue={data.me.jersey_number ?? ""}
                />
              </Field>
            </div>
            <Field label={t("عکس پروفایل", "Profilbild")}>
              <UploadField onUpload={(path) => setAvatar(path)} />
            </Field>
            {saved && (
              <p className="error-inline">
                <Check size={15} />
                {t("اطلاعاتت ذخیره شد.", "Deine Angaben wurden gespeichert.")}
              </p>
            )}
            <ActionError error={action.error} />
            <SaveButton pending={action.isPending} />
          </form>
          <Button
            variant="ghost"
            className="mt-5"
            onClick={() => {
              action.reset();
              setPinOpen(true);
            }}
          >
            <LockKeyhole />
            {t("تغییر رمز ۴ رقمی", "Vierstellige PIN ändern")}
          </Button>
        </div>
      </div>
      <div className="section-space">
        <div className="section-heading">
          <h2>{t("تاریخچه پرداخت‌های من", "Meine Zahlungshistorie")}</h2>
        </div>
        <div className="panel">
          {payments.map((t) => (
            <div className="list-row" key={t.id}>
              <div className="stat-icon">
                <Wallet />
              </div>
              <div className="list-row-body">
                <strong>{t.description}</strong>
                <small>{dateFa(t.occurred_at)}</small>
              </div>
              <strong className="income text-xs">{money(t.amount)}</strong>
            </div>
          ))}
          {!payments.length && (
            <Empty text={t("هنوز پرداختی به نام شما ثبت نشده است.", "Für dich wurden noch keine Zahlungen erfasst.")} icon={<Wallet />} />
          )}
        </div>
      </div>
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} title={t("تغییر رمز ورود", "PIN ändern")}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "pin",
                current: String(f.get("current")),
                next: String(f.get("next")),
              })
              .then(() => {
                setPinOpen(false);
                setSaved(true);
              })
              .catch(() => {});
          }}
        >
          <Field label={t("رمز فعلی", "Aktuelle PIN")}>
            <input
              name="current"
              aria-label={t("رمز فعلی", "Aktuelle PIN")}
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={4}
              required
              autoComplete="current-password"
            />
          </Field>
          <Field label={t("رمز جدید", "Neue PIN")}>
            <input
              name="next"
              aria-label={t("رمز جدید", "Neue PIN")}
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={4}
              required
              autoComplete="new-password"
            />
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label={t("ذخیره رمز جدید", "Neue PIN speichern")} />
        </form>
      </Modal>
    </>
  );
}
export function AdminPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const action = useAction();
  const [filter, setFilter] = useState("pending");
  const [confirm, setConfirm] = useState<{
    id: string;
    name: string;
    change: "inactive" | "admin" | "member" | "rejected";
  }>();
  const auditLog = useQuery({ queryKey: ["admin-audit-log"], queryFn: () => getAuditLog() });
  if (data.me.role !== "admin")
    return <Empty text={t("این بخش فقط برای مدیر تیم است.", "Dieser Bereich ist nur für Teamadmins verfügbar.")} icon={<ShieldCheck />} />;
  const memberName = (id: string) => data.members.find((m) => m.id === id)?.full_name ?? id;
  const auditLabel = (a: string) =>
    (
      {
        "member.approved": t("تایید عضویت", "Mitgliedschaft bestätigt"),
        "member.rejected": t("رد عضویت", "Mitgliedschaft abgelehnt"),
        "member.inactive": t("غیرفعال کردن عضو", "Mitglied deaktiviert"),
        "member.admin": t("ارتقا به مدیر", "Zum Admin ernannt"),
        "member.member": t("تبدیل به عضو", "Zum Mitglied herabgestuft"),
        "match.created": t("ساخت بازی", "Spiel erstellt"),
        "match.updated": t("ویرایش بازی", "Spiel bearbeitet"),
        "transaction.created": t("ثبت تراکنش", "Transaktion erfasst"),
        "transaction.updated": t("ویرایش تراکنش", "Transaktion bearbeitet"),
        "timerController.allowed": t("اجازه کنترل تایمر", "Timer-Steuerung erlaubt"),
        "timerController.removed": t("لغو اجازه کنترل تایمر", "Timer-Steuerung entzogen"),
      } as Record<string, string>
    )[a] ?? a;
  const auditDetail = (entry: AuditLogEntry) => {
    const d = (entry.detail && typeof entry.detail === "object" && !Array.isArray(entry.detail) ? entry.detail : {}) as Record<string, unknown>;
    const title = d["title"];
    const description = d["description"];
    if (typeof title === "string" && title) return ` · ${title}`;
    if (typeof description === "string" && description) return ` · ${description}`;
    return "";
  };
  const members = data.members.filter((m) =>
    filter === "pending"
      ? m.status === "pending"
      : filter === "active"
        ? m.status === "approved"
        : m.status === "inactive" || m.status === "rejected",
  );
  return (
    <>
      <Heading title={t("پنل مدیریت", "Admin-Bereich")} subtitle={t("تیم خوب، با همراهی و اعتماد ساخته می‌شود.", "Ein gutes Team entsteht durch Zusammenarbeit und Vertrauen.")} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <Link to="/tasks">
            <ClipboardList />
            {t("تقسیم کارها", "Aufgaben")}
          </Link>
        </Button>
      </div>
      <div className="filter-tabs">
        <Button
          variant="ghost"
          className={filter === "pending" ? "active" : ""}
          onClick={() => setFilter("pending")}
        >
          {t("در انتظار تایید", "Ausstehend")} · {fa(data.members.filter((m) => m.status === "pending").length)}
        </Button>
        <Button
          variant="ghost"
          className={filter === "active" ? "active" : ""}
          onClick={() => setFilter("active")}
        >
          {t("اعضای تیم", "Teammitglieder")}
        </Button>
        <Button
          variant="ghost"
          className={filter === "inactive" ? "active" : ""}
          onClick={() => setFilter("inactive")}
        >
          {t("غیرفعال", "Inaktiv")}
        </Button>
      </div>
      <ActionError error={action.error} />
      <div className="admin-grid">
        {members.map((m) => (
          <article className="member-card" key={m.id}>
            <div className="member-top">
              <Avatar member={m} />
              <div className="list-row-body">
                <strong>{m.full_name}</strong>
                <small dir="ltr">+{m.whatsapp_number}</small>
              </div>
              <span className="tag muted">
                {m.role === "admin"
                  ? t("مدیر", "Admin")
                  : m.status === "pending"
                    ? t("در انتظار تایید", "Ausstehend")
                    : m.status === "approved"
                      ? t("عضو تیم", "Teammitglied")
                      : t("غیرفعال", "Inaktiv")}
              </span>
            </div>
            <div className="member-actions">
              {m.status === "pending" || m.status === "inactive" || m.status === "rejected" ? (
                <>
                  <Button
                    size="sm"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({ action: "member", id: m.id, change: "approved" })
                    }
                  >
                    <Check />
                    {t("تایید عضویت", "Mitgliedschaft bestätigen")}
                  </Button>
                  {m.status === "pending" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setConfirm({ id: m.id, name: m.full_name, change: "rejected" })
                      }
                    >
                      <X />
                      {t("رد کردن", "Ablehnen")}
                    </Button>
                  )}
                </>
              ) : m.id !== data.me.id ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        id: m.id,
                        name: m.full_name,
                        change: m.role === "admin" ? "member" : "admin",
                      })
                    }
                  >
                    <ShieldCheck />
                    {m.role === "admin" ? t("تبدیل به عضو", "Zum Mitglied herabstufen") : t("ارتقا به مدیر", "Zum Admin ernennen")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirm({ id: m.id, name: m.full_name, change: "inactive" })}
                  >
                    {t("غیرفعال کردن", "Deaktivieren")}
                  </Button>
                </>
              ) : null}
              {m.whatsapp_number && (
                <Button variant="ghost" size="sm" asChild>
                  <a
                    href={`https://wa.me/${normalizePhone(m.whatsapp_number)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Phone />
                    WhatsApp
                  </a>
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
      {!members.length && (
        <div className="panel">
          <Empty
            text={filter === "pending" ? t("درخواست جدیدی برای تایید نیست.", "Keine neuen Mitgliedsanfragen.") : t("عضوی در این بخش نیست.", "In diesem Bereich gibt es keine Mitglieder.")}
            icon={<ShieldCheck />}
          />
        </div>
      )}
      <div className="section-space">
        <div className="section-heading">
          <h2>{t("ثبت کارهای مدیر", "Admin-Protokoll")}</h2>
        </div>
        <div className="panel">
          {auditLog.isPending && (
            <Empty text={t("در حال بارگذاری...", "Wird geladen...")} icon={<ShieldCheck />} />
          )}
          {auditLog.error && (
            <p className="error-inline">
              {t("ثبت کارهای مدیر دریافت نشد.", "Das Admin-Protokoll konnte nicht geladen werden.")}
            </p>
          )}
          {(auditLog.data ?? []).map((entry) => (
            <div className="list-row" key={entry.id}>
              <div className="stat-icon">
                <ShieldCheck />
              </div>
              <div className="list-row-body">
                <strong>{auditLabel(entry.action)}</strong>
                <small>
                  {memberName(entry.actor_id)}
                  {entry.target_user_id ? ` ← ${memberName(entry.target_user_id)}` : ""}
                  {auditDetail(entry)}
                </small>
              </div>
              <small className="text-muted-foreground">
                {dateFa(entry.created_at)} · {timeFa(entry.created_at)}
              </small>
            </div>
          ))}
          {!auditLog.isPending && !auditLog.error && !(auditLog.data ?? []).length && (
            <Empty
              text={t("هنوز کاری ثبت نشده است.", "Es wurden noch keine Aktionen protokolliert.")}
              icon={<ShieldCheck />}
            />
          )}
        </div>
      </div>
      <Modal open={!!confirm} onClose={() => setConfirm(undefined)} title={t("تایید تغییر عضویت", "Mitgliedschaftsänderung bestätigen")}>
        <p className="text-muted-foreground mb-6 leading-7">
          {t("آیا تغییر وضعیت", "Möchtest du den Status von")} «{confirm?.name}» {t("را تایید می‌کنی؟", "ändern?")}
        </p>
        <ActionError error={action.error} />
        <div className="flex gap-3">
          <Button
            disabled={action.isPending}
            onClick={async () => {
              if (!confirm) return;
              await action
                .mutateAsync({ action: "member", id: confirm.id, change: confirm.change })
                .then(() => setConfirm(undefined))
                .catch(() => {});
            }}
          >
            {t("تایید تغییر", "Änderung bestätigen")}
          </Button>
          <Button variant="outline" onClick={() => setConfirm(undefined)}>
            {t("انصراف", "Abbrechen")}
          </Button>
        </div>
      </Modal>
    </>
  );
}
