import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  CalendarPlus,
  MapPin,
  Clock3,
  Users,
  Plus,
  Check,
  X,
  Share2,
  Wallet,
  Trophy,
  ClipboardList,
  ArrowLeft,
  Goal,
  Pencil,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions, timersOptions } from "@/lib/team/queries";
import { triggerHapticFeedback } from "@/lib/team/haptics";
import { topScorers } from "@/lib/team/timer";
import { localizeMatchTitle, tr, useT } from "@/lib/team/i18n";
import { roster, fa, money, dateFa, timeFa, dayNum, monthName, berlinLocalToIso, isoToBerlinLocal, berlinDateKey, TIME_ZONE, type Match, type Member } from "@/lib/team/rules";
import court from "@/assets/futsal-court.jpg.asset.json";
import {
  Heading,
  Section,
  Avatar,
  Empty,
  Modal,
  Field,
  useAction,
  ActionError,
  SaveButton,
} from "./shared";
const positionLabel = (position: string, t: (fa: string, de: string) => string) =>
  t(
    position,
    ({ بازیکن: "Spieler", دروازه‌بان: "Torwart", مدافع: "Verteidiger", مهاجم: "Stürmer" } as Record<
      string,
      string
    >)[position] ?? position,
  );
export function MatchForm({
  open,
  onClose,
  match,
}: {
  open: boolean;
  onClose: () => void;
  match?: Match | undefined;
}) {
  const action = useAction();
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={match ? t("ویرایش بازی", "Spiel bearbeiten") : t("بازی تازه", "Neues Spiel")}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          await action
            .mutateAsync({
              action: "match",
              ...(match ? { id: match.id } : {}),
              title:
                match && String(f.get("title")) === localizeMatchTitle(match.title)
                  ? match.title
                  : String(f.get("title")),
              starts_at: berlinLocalToIso(String(f.get("date"))),
              location: String(f.get("location")),
              max_players: Number(f.get("max")),
              cost: Number(f.get("cost")),
            })
            .then(onClose)
            .catch(() => {});
        }}
      >
        <Field label={t("عنوان بازی", "Spielname")}>
          <input
            aria-label={t("عنوان بازی", "Spielname")}
            name="title"
            defaultValue={localizeMatchTitle(match?.title ?? t("بازی هفتگی", "Wöchentliches Spiel"))}
            required
            maxLength={80}
          />
        </Field>
        <Field label={t("تاریخ و ساعت", "Datum und Uhrzeit")}>
          <input
            aria-label={t("تاریخ و ساعت", "Datum und Uhrzeit")}
            type="datetime-local"
            name="date"
            dir="ltr"
            defaultValue={match ? isoToBerlinLocal(match.starts_at) : undefined}
            required
          />
        </Field>
        <Field label={t("نام سالن", "Hallenname")}>
          <input
            aria-label={t("نام سالن", "Hallenname")}
            name="location"
            defaultValue={match?.location}
            required
            maxLength={150}
          />
        </Field>
        <div className="form-grid">
          <Field label={t("ظرفیت بازیکنان", "Spielerkapazität")}>
            <input
              aria-label={t("ظرفیت بازیکنان", "Spielerkapazität")}
              type="number"
              name="max"
              min={2}
              max={30}
              defaultValue={match?.max_players ?? 12}
              required
            />
          </Field>
          <Field label={t("هزینه هر نفر (€)", "Kosten pro Person (€)")}>
            <input
              aria-label={t("هزینه هر نفر", "Kosten pro Person")}
              type="number"
              name="cost"
              min={0}
              defaultValue={match?.cost ?? 100000}
              required
            />
          </Field>
        </div>
        <ActionError error={action.error} />
        <SaveButton pending={action.isPending} label={match ? t("ذخیره بازی", "Spiel speichern") : t("ایجاد بازی", "Spiel erstellen")} />
      </form>
    </Modal>
  );
}
export function RsvpButtons({ match }: { match: Match }) {
  const { data } = useSuspenseQuery(teamOptions);
  const action = useAction();
  const t = useT();
  const response = match.attendance.find((a) => a.user_id === data.me.id)?.response;
  const ended = new Date(match.starts_at) <= new Date();
  const submitRsvp = (nextResponse: "in" | "out") => {
    triggerHapticFeedback();
    action.mutate({ action: "rsvp", matchId: match.id, response: nextResponse });
  };
  return (
    <div>
      <div className="match-response">
        <Button
          variant="default"
          className={
            response === "in"
              ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
              : "bg-emerald-600/90 text-white hover:bg-emerald-600 border border-emerald-400/40 shadow-sm"
          }
          disabled={ended || action.isPending}
          onClick={() => submitRsvp("in")}
        >
          <Check />
          {response === "in" ? t("حاضر هستی", "Du bist angemeldet") : t("حاضر هستم", "Ich bin dabei")}
        </Button>
        <Button
          variant="secondary"
          className={
            response === "out"
              ? "bg-rose-600 text-white hover:bg-rose-700"
              : "bg-slate-800 text-white hover:bg-slate-700 border border-white/15"
          }
          disabled={ended || action.isPending}
          onClick={() => submitRsvp("out")}
        >
          <X />
          {t("غایب هستم", "Ich bin nicht dabei")}
        </Button>
      </div>
      <ActionError error={action.error} />
    </div>
  );
}

function shareMatch(match: Match, members: Member[]) {
  const r = roster(match);
  const names = r.players
    .map(
      (p, i) => `${fa(i + 1)}. ${members.find((m) => m.id === p.user_id)?.full_name ?? tr("عضو تیم", "Teammitglied")}`,
    )
    .join("\n");
  const waiting = r.waitlist
    .map((p) => members.find((m) => m.id === p.user_id)?.full_name ?? tr("عضو تیم", "Teammitglied"))
    .join("، ");
  const text = `⚽ Footballfans\n${localizeMatchTitle(match.title)}\n📅 ${dateFa(match.starts_at, true)} · ${timeFa(match.starts_at)}\n📍 ${match.location}\n💰 ${money(match.cost)}\n\n${tr("بازیکنان حاضر:", "Angemeldete Spieler:")}\n${names || tr("هنوز کسی ثبت‌نام نکرده", "Noch keine Anmeldungen")}\n${waiting ? `\n${tr("لیست انتظار:", "Warteliste:")} ${waiting}` : ""}\n${fa(r.remaining)} ${tr("جای خالی", "freie Plätze")}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}
/** Berlin wall time "YYYYMMDDTHHMMSS" for an ISO instant (for .ics DTSTART/DTEND). */
function berlinWallIcs(iso: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p["year"]}${p["month"]}${p["day"]}T${p["hour"]}${p["minute"]}${p["second"]}`;
}

const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Build a 2-hour calendar event for a match and download it as a .ics file. Client-side only. */
export function downloadMatchIcs(match: Match) {
  const start = new Date(match.starts_at);
  const end = new Date(start.getTime() + 2 * 60 * 60_000);
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Footballfans//Futsal Match//EN",
    "BEGIN:VEVENT",
    `UID:${match.id}@footballfans`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART;TZID=${TIME_ZONE}:${berlinWallIcs(match.starts_at)}`,
    `DTEND;TZID=${TIME_ZONE}:${berlinWallIcs(end.toISOString())}`,
    `SUMMARY:${icsEscape(localizeMatchTitle(match.title))}`,
    `LOCATION:${icsEscape(match.location)}`,
    `DESCRIPTION:${icsEscape(`Footballfans · ${match.location}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "match.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
function shareRsvpLink(match?: Match) {
  const rsvpUrl = `${window.location.origin}/rsvp`;
  const text = match
    ? `⚽ Footballfans - ${tr("اعلام حضور سریع", "Schnelle Anmeldung")}\n${localizeMatchTitle(match.title)}\n📅 ${dateFa(match.starts_at, true)} · ${timeFa(match.starts_at)}\n📍 ${match.location}\n\n${tr("برای ثبت حضور یا غیاب، روی لینک زیر بزنید و اسم خودتان را انتخاب کنید:", "Melde dich über den folgenden Link an oder ab und wähle deinen Namen aus:")}\n${rsvpUrl}`
    : `⚽ Footballfans - ${tr("اعلام حضور سریع در بازی هفتگی", "Schnelle Anmeldung zum Wochenspiel")}\n\n${tr("برای ثبت حضور یا غیاب، روی لینک زیر بزنید و اسم خودتان را انتخاب کنید:", "Melde dich über den folgenden Link an oder ab und wähle deinen Namen aus:")}\n${rsvpUrl}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}
export function MatchesPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Match>();
  const [tab, setTab] = useState("upcoming");
  const [recurringBusy, setRecurringBusy] = useState(false);
  const [recurringDone, setRecurringDone] = useState(false);
  const upcomingMatches = data.matches
    .filter((m) => new Date(m.starts_at) > new Date())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // Template for recurring matches: the next upcoming match, else the latest match.
  const recurringBase = upcomingMatches[0] ?? data.matches[0];
  const createNextFourWeeks = async () => {
    if (!recurringBase || recurringBusy) return;
    triggerHapticFeedback();
    setRecurringBusy(true);
    setRecurringDone(false);
    try {
      const base = new Date(recurringBase.starts_at).getTime();
      for (const weeks of [1, 2, 3, 4]) {
        await action.mutateAsync({
          action: "match",
          title: recurringBase.title,
          starts_at: new Date(base + weeks * 7 * 24 * 60 * 60_000).toISOString(),
          location: recurringBase.location,
          max_players: recurringBase.max_players,
          cost: recurringBase.cost,
        });
      }
      setRecurringDone(true);
    } catch {
      // ActionError below shows the failure.
    } finally {
      setRecurringBusy(false);
    }
  };
  const matches = data.matches
    .filter((m) =>
      tab === "upcoming" ? new Date(m.starts_at) > new Date() : new Date(m.starts_at) <= new Date(),
    )
    .sort((a, b) =>
      tab === "upcoming"
        ? a.starts_at.localeCompare(b.starts_at)
        : b.starts_at.localeCompare(a.starts_at),
    );
  return (
    <>
      <Heading title={t("بازی‌های هفتگی", "Wöchentliche Spiele")} subtitle={t("قرار این هفته‌مان را از دست نده!", "Verpasse unser Spiel diese Woche nicht!")}>
        <div className="flex flex-wrap items-center gap-2">
          {data.me.role === "admin" && (
            <>
              <Button variant="outline" onClick={() => shareRsvpLink(upcomingMatches[0])}>
                <Send />
                {t("ارسال لینک رای‌گیری", "Anmeldelink senden")}
              </Button>
              <Button
                onClick={() => {
                  setEditing(undefined);
                  setOpen(true);
                }}
              >
                <Plus />
                {t("بازی تازه", "Neues Spiel")}
              </Button>
              {recurringBase && (
                <Button
                  variant="outline"
                  disabled={recurringBusy}
                  onClick={createNextFourWeeks}
                  title={t("۴ بازی بعدی را با همان عنوان، سالن، ظرفیت و هزینه می‌سازد", "Erstellt die nächsten 4 Spiele mit demselben Namen, Ort, Kapazität und Kosten")}
                >
                  <CalendarPlus />
                  {recurringBusy
                    ? t("در حال ساخت...", "Wird erstellt...")
                    : recurringDone
                      ? t("۴ بازی ساخته شد ✓", "4 Spiele erstellt ✓")
                      : t("ساخت ۴ هفته بعد", "Nächste 4 Wochen erstellen")}
                </Button>
              )}
            </>
          )}
        </div>
      </Heading>
      <ActionError error={action.error} />
      <div className="filter-tabs">
        <Button
          variant="ghost"
          className={tab === "upcoming" ? "active" : ""}
          onClick={() => setTab("upcoming")}
        >
          {t("بازی‌های پیش رو", "Bevorstehende Spiele")}
        </Button>
        <Button
          variant="ghost"
          className={tab === "past" ? "active" : ""}
          onClick={() => setTab("past")}
        >
          {t("بازی‌های گذشته", "Vergangene Spiele")}
        </Button>
      </div>
      <div className="match-list">
        {matches.map((match) => {
          const r = roster(match);
          const isUpcoming = new Date(match.starts_at) > new Date();
          return (
            <article className="match-card" key={match.id}>
              <div className="match-card-top">
                <div className="date-square">
                  <strong>
                    {dayNum(match.starts_at)}
                  </strong>
                  <small>
                    {monthName(match.starts_at)}
                  </small>
                </div>
                <div className="list-row-body">
                  <h2>{localizeMatchTitle(match.title)}</h2>
                  <div className="match-meta">
                    <span>
                      <Clock3 />
                      {timeFa(match.starts_at)}
                    </span>
                    <span>
                      <MapPin />
                      {match.location}
                    </span>
                    <span>
                      <Wallet />
                      {money(match.cost)}
                    </span>
                  </div>
                </div>
                {data.me.role === "admin" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title={t("ویرایش بازی", "Spiel bearbeiten")}
                    aria-label={t("ویرایش بازی", "Spiel bearbeiten")}
                    onClick={() => {
                      setEditing(match);
                      setOpen(true);
                    }}
                  >
                    <Pencil />
                  </Button>
                )}
              </div>
              <div className="match-card-roster">
                <div className="roster-title">
                  <span>
                    {t("بازیکنان حاضر", "Angemeldete Spieler")} · {fa(r.players.length)} {t("از", "von")} {fa(match.max_players)} {t("نفر", "Plätzen")}
                  </span>
                  <span className="income">
                    {r.remaining ? `${fa(r.remaining)} ${t("جای خالی", "freie Plätze")}` : t("ظرفیت تکمیل", "Ausgebucht")}
                  </span>
                </div>
                <div
                  className="progress-track capacity"
                  role="progressbar"
                  aria-valuenow={r.players.length}
                  aria-valuemin={0}
                  aria-valuemax={match.max_players}
                  aria-label={t("ظرفیت بازی", "Spielkapazität")}
                >
                  <div
                    className={`progress-fill${r.remaining ? "" : " full"}`}
                    style={{ width: `${match.max_players ? Math.min(100, Math.round((r.players.length / match.max_players) * 100)) : 0}%` }}
                  />
                </div>
                {r.players.length > 0 && (
                  <div className="avatar-stack roster-stack">
                    {r.players.slice(0, 8).map((p) => (
                      <Link key={p.user_id} to="/pass/$playerId" params={{ playerId: p.user_id }} className="pass-link" aria-label={data.members.find((m) => m.id === p.user_id)?.full_name}><Avatar member={data.members.find((m) => m.id === p.user_id)} /></Link>
                    ))}
                    {r.players.length > 8 && (
                      <span className="avatar avatar-more">+{fa(r.players.length - 8)}</span>
                    )}
                  </div>
                )}
                <div className="roster-players">
                  {r.players.map((p) => {
                    const u = data.members.find((m) => m.id === p.user_id);
                    return (
                      <Link to="/pass/$playerId" params={{ playerId: p.user_id }} className="player-pill" key={p.user_id}>
                        <Avatar member={u} />
                        {u?.full_name}
                      </Link>
                    );
                  })}
                  {!r.players.length && (
                    <span className="text-muted-foreground text-xs">{t("اولین نفرِ این بازی باش!", "Melde dich als Erste:r an!")}</span>
                  )}
                </div>
                {r.waitlist.length > 0 && (
                  <div className="section-space">
                    <div className="roster-title">{t("لیست انتظار", "Warteliste")} · {fa(r.waitlist.length)}</div>
                    <div className="roster-players">
                      {r.waitlist.map((p) => (
                        <Link to="/pass/$playerId" params={{ playerId: p.user_id }} className="player-pill" key={p.user_id}>
                          {data.members.find((m) => m.id === p.user_id)?.full_name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="match-card-actions">
                <RsvpButtons match={match} />
                <div className="flex flex-wrap items-center gap-2">
                  {isUpcoming && (
                    <Button variant="outline" onClick={() => shareRsvpLink(match)}>
                      <Send />
                      {t("لینک رای‌گیری", "Anmeldelink")}
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => shareMatch(match, data.members)}>
                    <Share2 />
                    {t("ارسال لیست در واتساپ", "Liste per WhatsApp senden")}
                  </Button>
                  <Button variant="ghost" onClick={() => downloadMatchIcs(match)}>
                    <CalendarPlus />
                    {t("افزودن به تقویم", "Zum Kalender hinzufügen")}
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
        {!matches.length && (
          <div className="panel">
            <Empty
              text={
                tab === "upcoming"
                  ? t("هنوز بازی جدیدی برنامه‌ریزی نشده است.", "Es wurde noch kein neues Spiel geplant.")
                  : t("هنوز بازی‌ای برگزار نشده است.", "Bisher hat noch kein Spiel stattgefunden.")
              }
              icon={<CalendarDays />}
            />
          </div>
        )}
      </div>
      <MatchForm open={open} match={editing} onClose={() => setOpen(false)} />
    </>
  );
}
export function Dashboard() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const taskAction = useAction();
  const [open, setOpen] = useState(false);
  const next = data.matches
    .filter((m) => new Date(m.starts_at) > new Date())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const r = next ? roster(next) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // Countdown to the next match start (ISO instant; diff vs now is timezone-safe,
  // the displayed date/time itself is already Europe/Berlin via dateFa/timeFa).
  const countdown = next
    ? (() => {
        const diff = Math.max(0, new Date(next.starts_at).getTime() - now);
        return {
          days: Math.floor(diff / 86_400_000),
          hours: Math.floor(diff / 3_600_000) % 24,
          minutes: Math.floor(diff / 60_000) % 60,
          seconds: Math.floor(diff / 1_000) % 60,
          started: diff === 0,
        };
      })()
    : null;
  const stats = [...data.summary.stats].sort((a, b) => b.games - a.games);
  const my = data.summary.stats.find((s) => s.id === data.me.id);
  const announcements = data.posts.filter((p) => p.kind === "announcement").slice(0, 2);
  const tasks = data.teamTasks.filter((task) => task.status !== "done").slice(0, 3);
  return (
    <>
      <Heading
        title={t("سلام", "Hallo") + ` ${data.me.full_name.split(" ")[0]}${t("، خوش اومدی!", ", willkommen!")}`}
        subtitle={t("یک هفته تازه، یک بازی خوب، کنار هم‌تیمی‌ها.", "Eine neue Woche, ein gutes Spiel mit dem Team.")}
      >
        <span className="tag">
          <span className="live-dot" />
          {t("تیم ما، همیشه آماده", "Unser Team ist immer bereit")}
        </span>
      </Heading>
      <section className="match-banner">
        <img src={court.url} alt={t("زمین فوتسال و توپ آماده بازی", "Futsalplatz mit bereitliegendem Ball")} />
        <div className="banner-content">
          <div className="eyebrow">
            <CalendarDays />
            {next ? t("قرار بعدی تیم", "Nächstes Teamspiel") : t("وقت یک بازی تازه است", "Zeit für ein neues Spiel")}
          </div>
          <h2>{next ? localizeMatchTitle(next.title) : t("بازی بعدی، شروع یک رفاقت", "Das nächste Spiel ist der Anfang einer Freundschaft")}</h2>
          {next ? (
            <>
              <div className="banner-details">
                <span>
                  <CalendarDays />
                  {dateFa(next.starts_at, true)}
                </span>
                <span>
                  <Clock3 />
                  {timeFa(next.starts_at)}
                </span>
                <span>
                  <MapPin />
                  {next.location}
                </span>
              </div>
              {countdown && (
                <div className="countdown" aria-label={t("شمارش معکوس تا شروع بازی", "Countdown bis zum Spielbeginn")}>
                  {countdown.started ? (
                    <span>
                      <strong>●</strong>
                      {t("بازی شروع شده", "Das Spiel hat begonnen")}
                    </span>
                  ) : (
                    <>
                      <span>
                        <strong>{fa(countdown.days)}</strong>
                        {t("روز", "Tage")}
                      </span>
                      <span>
                        <strong>{fa(countdown.hours)}</strong>
                        {t("ساعت", "Std.")}
                      </span>
                      <span>
                        <strong>{fa(countdown.minutes)}</strong>
                        {t("دقیقه", "Min.")}
                      </span>
                      <span>
                        <strong>{fa(countdown.seconds)}</strong>
                        {t("ثانیه", "Sek.")}
                      </span>
                    </>
                  )}
                </div>
              )}
              <div className="banner-bottom">
                <RsvpButtons match={next} />
                <div className="avatar-stack">
                  {r?.players.slice(0, 4).map((p) => (
                    <Link key={p.user_id} to="/pass/$playerId" params={{ playerId: p.user_id }} className="pass-link" aria-label={data.members.find((m) => m.id === p.user_id)?.full_name}><Avatar member={data.members.find((m) => m.id === p.user_id)} /></Link>
                  ))}
                </div>
                <span className="banner-chip">{fa(r?.players.length ?? 0)} {t("هم‌تیمی آماده‌اند", "Teammitglieder sind dabei")}</span>
              </div>
            </>
          ) : (
            <>
              <p className="banner-empty">{t("زمین منتظر ماست. قرار بعدی تیم را با هم می‌سازیم.", "Der Platz wartet auf uns. Gemeinsam planen wir das nächste Spiel.")}</p>
              <div className="banner-bottom">
                {data.me.role === "admin" ? (
                  <Button onClick={() => setOpen(true)}>
                    <Plus />
                    {t("برنامه‌ریزی بازی", "Spiel planen")}
                  </Button>
                ) : (
                  <Button asChild>
                    <Link to="/matches">
                      {t("بازی‌های تیم", "Teamspiele")}
                      <ArrowLeft />
                    </Link>
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </section>
      <div className="overview-grid">
        <div className="stat-card">
          <div>
            <p className="stat-label">{t("اعضای تیم", "Teammitglieder")}</p>
            <div className="stat-value">
              {fa(data.members.filter((m) => m.status === "approved").length)}
              <small>{t("نفر", "Personen")}</small>
            </div>
            <div className="stat-sub">{t("هم‌تیمی‌های تاییدشده", "Bestätigte Teammitglieder")}</div>
          </div>
          <div className="stat-icon">
            <Users />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <p className="stat-label">{t("حاضری شما", "Deine Teilnahmen")}</p>
            <div className="stat-value">
              {fa(my?.games ?? 0)}
              <small>{t("بازی", "Spiele")}</small>
            </div>
            <div className="stat-sub">{t("از", "von")} {fa(data.summary.past_matches)} {t("بازی برگزارشده", "gespielten Spielen")}</div>
          </div>
          <div className="stat-icon">
            <Trophy />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <p className="stat-label">{t("موجودی صندوق", "Kassenstand")}</p>
            <div className="stat-value">
              {fa(data.summary.balance)}
              <small>€</small>
            </div>
            <div className="stat-sub">{t("شفاف، برای همه تیم", "Transparent für das ganze Team")}</div>
          </div>
          <div className="stat-icon">
            <Wallet />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <p className="stat-label">{t("کارهای شما", "Deine Aufgaben")}</p>
            <div className="stat-value">
              {fa(data.teamTasks.filter((task) => task.assignee_ids.includes(data.me.id) && task.status !== "done").length)}
              <small>{t("کار", "Aufgaben")}</small>
            </div>
            <div className="stat-sub">{t("مسئولیت‌های پیش رو", "Anstehende Aufgaben")}</div>
          </div>
          <div className="stat-icon">
            <ClipboardList />
          </div>
        </div>
      </div>
      <div className="dashboard-columns">
        <div>
          <Section title={t("خبرهای رختکن", "Neuigkeiten aus der Kabine")} to="/wall">
            {announcements.length ? (
              announcements.map((p) => (
                <article className="announcement" key={p.id}>
                  <h3>{t("اطلاعیه تیم", "Teammitteilung")}</h3>
                  <p>{p.body}</p>
                  <small>
                    {dateFa(p.created_at)} ·{" "}
                    {data.members.find((m) => m.id === p.user_id)?.full_name}
                  </small>
                </article>
              ))
            ) : (
              <div className="panel">
                <Empty text={t("خبر تازه‌ای نیست؛ همه‌چیز برای بازی آماده است.", "Keine Neuigkeiten – alles ist bereit fürs Spiel.")} />
              </div>
            )}
          </Section>
          <div className="section-space">
            <Section title={t("تقسیم کارهای تیم", "Teamaufgaben")} to="/tasks">
              <ActionError error={taskAction.error} />
              <div className="panel">
                {tasks.length ? (
                  tasks.map((task) => (
                    <div className="list-row" key={task.id}>
                      <span className="task-check" />
                      <div className="list-row-body">
                        <strong>{task.title}</strong>
                        <small>
                          {task.assignee_ids
                            .map((id) => data.members.find((member) => member.id === id)?.full_name)
                            .filter(Boolean)
                            .join(", ") || t("عضو نامشخص", "Unbekanntes Mitglied")}
                        </small>
                      </div>
                      <span className="tag muted">{t("در انتظار انجام", "Ausstehend")}</span>
                      {(task.assignee_ids.includes(data.me.id) || data.me.role === "admin") && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={taskAction.isPending}
                          onClick={() =>
                            taskAction.mutate({
                              action: "teamTaskStatus",
                              id: task.id,
                              status: "done",
                            })
                          }
                        >
                          <Check />
                          {t("انجام دادم", "Erledigt")}
                        </Button>
                      )}
                    </div>
                  ))
                ) : (
                  <Empty text={t("هنوز مسئولیتی تعیین نشده است.", "Es wurden noch keine Aufgaben zugewiesen.")} icon={<ClipboardList />} />
                )}
              </div>
            </Section>
          </div>
        </div>
        <div>
          <Section title={t("هم‌تیمی‌های همیشه حاضر", "Die treuesten Teammitglieder")} to="/leaderboard">
            <div className="panel">
              {stats.length ? (
                stats.slice(0, 4).map((s, i) => (
                  <div className="list-row" key={s.id}>
                    <span className={`row-rank${i < 3 ? " top" : ""}`}>
                      {i === 0 ? <Trophy size={18} /> : fa(i + 1)}
                    </span>
                    <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-link" aria-label={data.members.find((m) => m.id === s.id)?.full_name}><Avatar member={data.members.find((m) => m.id === s.id)} /></Link>
                    <div className="list-row-body">
                      <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-name"><strong>{data.members.find((m) => m.id === s.id)?.full_name}</strong></Link>
                      <small>{positionLabel(data.members.find((m) => m.id === s.id)?.position ?? "", t)}</small>
                    </div>
                    <div className="row-value">
                      {fa(s.games)}
                      <small>{t("بازی", "Spiele")}</small>
                    </div>
                  </div>
                ))
              ) : (
                <Empty text={t("اولین بازی، شروع جدول حاضری است.", "Mit dem ersten Spiel beginnt die Teilnahmetabelle.")} icon={<Trophy />} />
              )}
            </div>
          </Section>
          <div className="section-space">
            <Section title={t("آخرین گردش صندوق", "Letzte Kassenbewegungen")} to="/budget">
              <div className="panel">
                {data.transactions.slice(0, 3).map((t) => (
                  <div className="list-row" key={t.id}>
                    <div className="stat-icon">
                      <Wallet />
                    </div>
                    <div className="list-row-body">
                      <strong>{t.description}</strong>
                      <small>{dateFa(t.occurred_at)}</small>
                    </div>
                    <div className={`row-value ${t.kind === "income" ? "income" : "expense"}`}>
                      {t.kind === "income" ? "+" : "−"}
                      {fa(t.amount)}
                      <small>€</small>
                    </div>
                  </div>
                ))}
                {!data.transactions.length && (
                  <Empty text={t("اولین پرداخت تیم اینجا ثبت می‌شود.", "Die erste Teamzahlung wird hier angezeigt.")} icon={<Wallet />} />
                )}
              </div>
            </Section>
          </div>
        </div>
      </div>
      <MatchForm open={open} onClose={() => setOpen(false)} />
    </>
  );
}
export function LeaderboardPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const { data: timersData } = useSuspenseQuery(timersOptions);
  const t = useT();
  const ranked = [...data.summary.stats].sort((a, b) => b.games - a.games);
  const gamesByMember = new Map(ranked.map((s) => [s.id, s.games]));
  // Goals recorded in the timers still stored (today's timers only — history resets on newDay).
  const scorerTotals = new Map<string, number>();
  const todayKey = berlinDateKey(Date.now());
  for (const timer of timersData.timers) {
    // Only timers created today (Berlin) count; a row without a usable
    // created_at is treated as today, so real today's data is never lost.
    const created = (timer as { created_at?: string | null }).created_at;
    if (created && !Number.isNaN(Date.parse(created)) && berlinDateKey(created) !== todayKey)
      continue;
    if ((timer.state as { testMode?: boolean } | null)?.testMode) continue; // Test-mode timers never count.
    for (const s of topScorers(timer.state)) {
      scorerTotals.set(s.userId, (scorerTotals.get(s.userId) ?? 0) + s.goals);
    }
  }
  const scorers = [...scorerTotals.entries()]
    .map(([userId, goals]) => ({ userId, goals }))
    .sort((a, b) => b.goals - a.goals || (gamesByMember.get(b.userId) ?? 0) - (gamesByMember.get(a.userId) ?? 0));
  // Player of the week = top scorer this week, tie-broken by attendance. Wins are recorded
  // per team name, not per player, so no "most wins" claim is made here.
  const playerOfTheWeek = scorers[0];
  const playerOfTheWeekMember = playerOfTheWeek
    ? data.members.find((m) => m.id === playerOfTheWeek.userId)
    : undefined;
  return (
    <>
      <Heading title={t("جدول بیشترین حاضری", "Teilnahme-Rangliste")} subtitle={t("رفاقت یعنی همیشه پای تیم بودن.", "Teamgeist heißt, immer für das Team da zu sein.")} />
      {playerOfTheWeek && playerOfTheWeekMember && (
        <div className="panel section-space" style={{ borderColor: "rgb(16 185 129 / 0.4)" }}>
          <div className="list-row">
            <span className="row-rank top">
              <Goal size={18} />
            </span>
            <Link to="/pass/$playerId" params={{ playerId: playerOfTheWeekMember.id }} className="pass-link" aria-label={playerOfTheWeekMember.full_name}><Avatar large member={playerOfTheWeekMember} /></Link>
            <div className="list-row-body">
              <Link to="/pass/$playerId" params={{ playerId: playerOfTheWeekMember.id }} className="pass-name"><strong>{playerOfTheWeekMember.full_name}</strong></Link>
              <small>{t("بازیکن هفته", "Spieler:in der Woche")} · {t("بهترین گلزن این هفته", "Top-Torschütze:in diese Woche")}</small>
            </div>
            <div className="row-value">
              {fa(playerOfTheWeek.goals)}
              <small>{t("گل", "Tore")}</small>
            </div>
          </div>
          <p className="text-xs text-muted-foreground" style={{ marginTop: 8 }}>
            {t(
              "فقط گل‌های ثبت‌شده در تایمرهای امروز؛ رکورد فصل نیست.",
              "Nur Tore, die in den heutigen Timern erfasst wurden – kein Saisonrekord.",
            )}
          </p>
        </div>
      )}
      <div className="leaderboard-top">
        {ranked.slice(0, 3).map((s, i) => (
          <div className={`podium podium-${i + 1}`} key={s.id}>
            <Trophy className={`medal medal-${i === 0 ? "gold" : i === 1 ? "silver" : "bronze"}`} />
            <div>
              <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-link" aria-label={data.members.find((m) => m.id === s.id)?.full_name}><Avatar large member={data.members.find((m) => m.id === s.id)} /></Link>
            </div>
            <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-name"><strong>{data.members.find((m) => m.id === s.id)?.full_name}</strong></Link>
            <small>{t("رتبه", "Platz")} {fa(i + 1)}</small>
            <p>
              {fa(s.games)} <small>{t("بازی", "Spiele")}</small>
            </p>
          </div>
        ))}
      </div>
      <div className="panel">
        {ranked.map((s, i) => {
          const pct = data.summary.past_matches
            ? Math.round((s.games / data.summary.past_matches) * 100)
            : 0;
          return (
            <div className="list-row" key={s.id}>
              <span className={`row-rank${i < 3 ? " top" : ""}`}>{fa(i + 1)}</span>
              <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-link" aria-label={data.members.find((m) => m.id === s.id)?.full_name}><Avatar member={data.members.find((m) => m.id === s.id)} /></Link>
              <div className="list-row-body">
                <Link to="/pass/$playerId" params={{ playerId: s.id }} className="pass-name"><strong>{data.members.find((m) => m.id === s.id)?.full_name}</strong></Link>
                <small>{positionLabel(data.members.find((m) => m.id === s.id)?.position ?? "", t)}</small>
                <div className="progress-track" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <span className="tag">
                {fa(pct)}
                % {t("حاضری", "Teilnahme")}
              </span>
              <span className="row-value">{fa(s.games)} {t("بازی", "Spiele")}</span>
            </div>
          );
        })}
        {!ranked.length && <Empty text={t("بعد از اولین بازی، جدول حاضری شکل می‌گیرد.", "Nach dem ersten Spiel wird die Teilnahmetabelle angezeigt.")} />}
      </div>
      <div className="section-space">
        <Section title={t("بهترین گلزنان", "Top-Torschützen")}>
          <div className="panel">
            {scorers.length ? (
              scorers.slice(0, 5).map((s, i) => {
                const member = data.members.find((m) => m.id === s.userId);
                return (
                  <div className="list-row" key={s.userId}>
                    <span className={`row-rank${i < 3 ? " top" : ""}`}>
                      {i === 0 ? <Goal size={18} /> : fa(i + 1)}
                    </span>
                    <Link to="/pass/$playerId" params={{ playerId: member?.id ?? s.userId }} className="pass-link" aria-label={member?.full_name}><Avatar member={member} /></Link>
                    <div className="list-row-body">
                      <Link to="/pass/$playerId" params={{ playerId: member?.id ?? s.userId }} className="pass-name"><strong>{member?.full_name ?? t("بازیکن", "Spieler:in")}</strong></Link>
                      <small>{positionLabel(member?.position ?? "", t)}</small>
                    </div>
                    <div className="row-value">
                      {fa(s.goals)}
                      <small>{t("گل", "Tore")}</small>
                    </div>
                  </div>
                );
              })
            ) : (
              <Empty text={t("هنوز گلی در تایمر امروز ثبت نشده است.", "Heute wurde noch kein Tor im Timer erfasst.")} icon={<Goal />} />
            )}
            <p className="text-xs text-muted-foreground" style={{ marginTop: 8 }}>
              {t(
                "گل‌های تایمرهای امروز؛ رکورد فصل نیست.",
                "Tore aus den heutigen Timern – kein Saisonrekord.",
              )}
            </p>
          </div>
        </Section>
      </div>
    </>
  );
}

