// Futsal Pass — deep navy asymmetric split-screen player card.
// SSR-safe: window/document/canvas/DeviceOrientationEvent are only touched
// inside useEffect or client-only event handlers. Font family is unchanged
// (the app's Vazirmatn theme); all labels use useT() for FA/DE.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ChevronLeft,
  Loader2,
  MessageCircle,
  Pencil,
  Star,
  ThumbsUp,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { passOptions, teamOptions } from "@/lib/team/queries";
import { fa } from "@/lib/team/rules";
import { localizeError, useT } from "@/lib/team/i18n";
import { Modal, ActionError } from "./shared";
import {
  FUTSAL_POSITIONS,
  PREFERRED_FEET,
  STRENGTH_COLORS,
  STRENGTH_KEYS,
  getPassUploadUrl,
  toggleEndorsement,
  updateFutsalPass,
  type FutsalPassData,
  type FutsalPosition,
  type PreferredFoot,
  type StrengthKey,
} from "@/lib/team/pass";

const SKILL_LABEL: Record<StrengthKey, [string, string]> = {
  teamwork: ["کار تیمی و هماهنگی", "Teamgeist"],
  shooting: ["شوت‌زنی", "Schusskraft"],
  passing: ["پاسکاری", "Passspiel"],
  dribbling: ["دریبل", "Dribbling"],
  defense: ["دفاع", "Verteidigung"],
  speed: ["سرعت", "Schnelligkeit"],
  stamina: ["استقامت", "Ausdauer"],
};
const POSITION_LABEL: Record<FutsalPosition, [string, string]> = {
  goalkeeper: ["دروازه‌بان", "Torwart"],
  defender: ["مدافع", "Verteidiger"],
  winger: ["بال کناری", "Flügelspieler"],
  pivot: ["پایوت", "Pivot"],
};
const POSITION_SHORT: Record<FutsalPosition, string> = {
  goalkeeper: "GK",
  defender: "DF",
  winger: "WG",
  pivot: "PV",
};
const FOOT_LABEL: Record<PreferredFoot, [string, string]> = {
  right: ["راست", "Rechts"],
  left: ["چپ", "Links"],
  both: ["هر دو", "Beide"],
};

function positionLabel(key: FutsalPosition, t: (fa: string, de: string) => string) {
  const [faL, deL] = POSITION_LABEL[key];
  return t(faL, deL);
}
function footLabel(key: PreferredFoot, t: (fa: string, de: string) => string) {
  const [faL, deL] = FOOT_LABEL[key];
  return t(faL, deL);
}
function skillLabel(key: StrengthKey, t: (fa: string, de: string) => string) {
  const [faL, deL] = SKILL_LABEL[key];
  return t(faL, deL);
}

export function FutsalPassCard({ playerId }: { playerId: string }) {
  const t = useT();
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(passOptions(playerId));
  const isOwner = data.meId === data.player.id;
  const [editOpen, setEditOpen] = useState(false);
  const goldAura = data.form.wins >= 3 || data.form.goalsLast5 >= 5;
  const isCutout = !!data.player.avatar_path && /\.png$/i.test(data.player.avatar_path);

  const endorse = useMutation({
    mutationFn: (skill: StrengthKey) =>
      toggleEndorsement({ data: { playerId: data.player.id, skillKey: skill } }),
    onMutate: async (skill) => {
      await qc.cancelQueries({ queryKey: ["pass", playerId] });
      const prev = qc.getQueryData<FutsalPassData>(["pass", playerId]);
      qc.setQueryData<FutsalPassData>(["pass", playerId], (old) => {
        if (!old) return old;
        const mine = old.endorsements.find((e) => e.skill === skill)?.mine ?? false;
        return {
          ...old,
          endorsements: old.endorsements.map((e) =>
            e.skill === skill
              ? { ...e, count: e.count + (mine ? -1 : 1), mine: !mine }
              : e,
          ),
          totalEndorsements: old.totalEndorsements + (mine ? -1 : 1),
        };
      });
      return { prev };
    },
    onError: (_e, _skill, ctx) => {
      if (ctx?.prev) qc.setQueryData(["pass", playerId], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["pass", playerId] }),
  });

  function shareWhatsApp() {
    const origin = window.location.origin;
    const url = `${origin}/pass/${data.player.id}`;
    const msg = t(
      `فوتسال پاس ${data.player.full_name} — ${data.goals} گل در ${data.matches} بازی. ببین: ${url}`,
      `Futsal-Pass von ${data.player.full_name} — ${data.goals} Tore in ${data.matches} Spielen. Ansehen: ${url}`,
    );
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  }

  const starsFilled = Math.min(5, Math.max(0, Math.ceil(data.totalEndorsements / 4)));
  const maxEndorse = Math.max(1, ...data.endorsements.map((e) => e.count));
  // Mockup shows each strength as a % of the most-endorsed skill (top = 100%).
  const skillPct = (count: number) => Math.round((count / maxEndorse) * 100);

  return (
    <div className="futsal-pass">
      <div className="futsal-pass-inner">
        <header className="futsal-pass-header">
          <Link to="/overview" className="futsal-pass-back" aria-label={t("بازگشت", "Zurück")}>
            <ChevronLeft />
          </Link>
          <div className="futsal-pass-title">
            <strong>{data.player.full_name}</strong>
            <small dir="ltr">FUTSAL PASS</small>
          </div>
          <button
            type="button"
            onClick={shareWhatsApp}
            className="futsal-pass-share"
            aria-label={t("اشتراک در واتساپ", "Über WhatsApp teilen")}
            title={t("اشتراک در واتساپ", "Über WhatsApp teilen")}
          >
            <MessageCircle size={20} />
          </button>
        </header>

        <div className="futsal-pass-hero">
          <PortraitColumn
            avatarUrl={data.player.avatar_url}
            name={data.player.full_name}
            goldAura={goldAura}
            isCutout={isCutout}
          />
          <div className="futsal-pass-stats">
            <div className="futsal-pass-pill">
              <span className="futsal-pass-jersey">#{fa(data.player.jersey_number ?? 0)}</span>
              <span className="futsal-pass-position">
                {POSITION_SHORT[data.player.futsal_position]} ·{" "}
                {positionLabel(data.player.futsal_position, t)}
              </span>
            </div>

            <div className="futsal-pass-grid">
              <StatCard color="#38BDF8" label={t("گل‌ها", "Tore")} value={fa(data.goals)} />
              <StatCard color="#34D399" label={t("بازی‌ها", "Spiele")} value={fa(data.matches)} />
              <StatCard color="#A78BFA" label={t("میانگین گل", "Tore pro Spiel")} value={data.goalsPerMatch} dir="ltr" />
              <StatCard color="#FB923C" label={t("پای تخصصی", "Starker Fuß")} value={footLabel(data.player.preferred_foot, t)} />
            </div>

            <div className="futsal-pass-skills">
              {data.endorsements.map((e) => (
                <div className="futsal-pass-skill" key={e.skill}>
                  <div className="futsal-pass-skill-top">
                    <span>
                      {skillLabel(e.skill, t)}
                    </span>
                    <span className="futsal-pass-skill-pct" style={{ color: STRENGTH_COLORS[e.skill] }}>
                      +{fa(skillPct(e.count))}%
                    </span>
                  </div>
                  <div className="futsal-pass-skill-row">
                    <div className="futsal-pass-bar">
                      <div
                        style={{
                          width: `${e.count > 0 ? Math.max(8, skillPct(e.count)) : 0}%`,
                          background: STRENGTH_COLORS[e.skill],
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isOwner || endorse.isPending}
                      onClick={() => endorse.mutate(e.skill)}
                      className={`futsal-pass-endorse${e.mine ? " active" : ""}`}
                      aria-label={t("تایید مهارت", "Fähigkeit bestätigen")}
                      title={isOwner ? t("مهارت خودت را نمی‌توانی تایید کنی.", "Eigene Fähigkeiten können nicht bestätigt werden.") : t("تایید مهارت", "Fähigkeit bestätigen")}
                    >
                      <ThumbsUp size={15} />
                      <span>+1</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="futsal-pass-endorse-summary">
              <span>
                <strong>{fa(data.totalEndorsements)}</strong> {t("تاییدها", "Bestätigungen")}
              </span>
              <span className="futsal-pass-stars" aria-label={t("تاییدها", "Bestätigungen")}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star
                    key={i}
                    size={15}
                    fill={i < starsFilled ? "#FBBF24" : "none"}
                    color="#FBBF24"
                  />
                ))}
              </span>
            </div>

            {data.form.results.length > 0 && (
              <div className="futsal-pass-form">
                <div className="futsal-pass-form-title">
                  <span>{t("۵ بازی اخیر", "Letzte 5 Spiele")}</span>
                </div>
                <div className="futsal-pass-badges" dir="ltr">
                  {data.form.results.map((r, i) => (
                    <span key={i} className={`futsal-pass-badge ${r === "W" ? "win" : r === "D" ? "draw" : "loss"}`}>
                      {r}
                    </span>
                  ))}
                </div>
                <div className="futsal-pass-form-rows">
                  <span>
                    {t("۵ بازی آخر", "Letzte 5 Spiele")}:{" "}
                    <strong dir="ltr">
                      {fa(data.form.wins)}W {fa(data.form.draws)}D {fa(data.form.losses)}L
                    </strong>
                  </span>
                  <span>
                    {t("گل در ۵ بازی آخر", "Tore in den letzten 5")}: <strong>{fa(data.form.goalsLast5)}</strong>
                  </span>
                  <span>
                    {t("فرم فعلی", "Aktuelle Form")}:{" "}
                    <strong className="futsal-pass-form-good">
                      {data.form.wins >= 3
                        ? t("عالی", "Ausgezeichnet")
                        : t("خوب", "Gut")}
                    </strong>
                  </span>
                </div>
                <p className="futsal-pass-form-note">
                  {t(
                    "فقط بازی‌هایی که در تایمر گل زده‌ای؛ برد تیم‌ها بر اساس نام تیم ثبت می‌شود، نه ترکیب بازیکنان.",
                    "Nur Spiele, in denen du im Timer getroffen hast – Siege werden nach Teamname erfasst, nicht nach Aufstellung.",
                  )}
                </p>
              </div>
            )}

            {isOwner && (
              <button type="button" className="futsal-pass-edit" onClick={() => setEditOpen(true)}>
                <Pencil size={16} />
                {t("ویرایش کارت", "Pass bearbeiten")}
              </button>
            )}
          </div>
        </div>

        {isOwner && (
          <EditPassDrawer
            open={editOpen}
            onClose={() => setEditOpen(false)}
            data={data}
            onSaved={() => {
              setEditOpen(false);
              qc.invalidateQueries({ queryKey: ["pass", playerId] });
              qc.invalidateQueries({ queryKey: ["team"] });
            }}
          />
        )}
      </div>
    </div>
  );
}

function StatCard({
  color,
  label,
  value,
  dir,
}: {
  color: string;
  label: string;
  value: string;
  dir?: "ltr";
}) {
  return (
    <div className="futsal-pass-stat" style={{ borderTopColor: color }}>
      <strong style={{ color }} dir={dir}>
        {value}
      </strong>
      <span>{label}</span>
    </div>
  );
}

function PortraitColumn({
  avatarUrl,
  name,
  goldAura,
  isCutout,
}: {
  avatarUrl: string | null;
  name: string;
  goldAura: boolean;
  isCutout: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const t = useT();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50 });
  const [gyroOn, setGyroOn] = useState(false);
  const [gyroAvailable, setGyroAvailable] = useState(false);

  // Optional gyroscope — client-only, registered in an effect.
  useEffect(() => {
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") return;
    setGyroAvailable(true);
    if (!gyroOn) return;
    const handler = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      // Clamped so the portrait never tilts out of its column/frame.
      setTilt({
        rx: Math.max(-6, Math.min(6, (e.beta - 45) / 6)),
        ry: Math.max(-8, Math.min(8, e.gamma / 6)),
        sx: Math.max(0, Math.min(100, 50 + e.gamma)),
        sy: Math.max(0, Math.min(100, 50 + (e.beta - 45))),
      });
    };
    window.addEventListener("deviceorientation", handler);
    return () => window.removeEventListener("deviceorientation", handler);
  }, [gyroOn]);

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setTilt({ rx: (0.5 - py) * 10, ry: (px - 0.5) * 12, sx: px * 100, sy: py * 100 });
  }
  function resetTilt() {
    setTilt({ rx: 0, ry: 0, sx: 50, sy: 50 });
  }
  async function enableGyro() {
    try {
      const doe = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<string>;
      };
      if (typeof doe.requestPermission === "function") {
        const res = await doe.requestPermission();
        if (res === "granted") setGyroOn(true);
      } else {
        setGyroOn(true);
      }
    } catch {
      // Gyroscope stays off; pointer tilt still works.
    }
  }

  return (
    <div className="futsal-pass-portrait-wrap">
      <div
        ref={ref}
        className={`futsal-pass-portrait${goldAura ? " gold" : ""}`}
        style={{
          transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          ["--sheen-x" as string]: `${tilt.sx}%`,
          ["--sheen-y" as string]: `${tilt.sy}%`,
        }}
        onPointerMove={onPointerMove}
        onPointerLeave={resetTilt}
      >
        <div className="futsal-pass-shield" aria-hidden="true">
          <svg viewBox="0 0 100 120" fill="none">
            <path
              d="M50 4 L92 18 V62 C92 92 74 108 50 116 C26 108 8 92 8 62 V18 Z"
              stroke="rgba(148,163,184,0.35)"
              strokeWidth="2"
            />
          </svg>
        </div>
        <div className="futsal-pass-glow" aria-hidden="true" />
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name}
            className={isCutout ? "futsal-pass-photo cutout" : "futsal-pass-photo"}
          />
        ) : (
          <div className="futsal-pass-silhouette" aria-hidden="true">
            <UserRound size={110} />
          </div>
        )}
        {!isCutout && avatarUrl && <div className="futsal-pass-fade" aria-hidden="true" />}
        <div className="futsal-pass-sheen" aria-hidden="true" />
      </div>
      {gyroAvailable && !gyroOn && (
        <button type="button" className="futsal-pass-gyro" onClick={enableGyro}>
          {t("حرکت با چرخش گوشی", "Bewegung per Gyroskop")}
        </button>
      )}
    </div>
  );
}

// Client-side image pipeline: resize/compress on <canvas> (max 600x800, q 0.82).
// Optional background removal is dynamically imported inside this handler only.
async function compressImage(
  file: File,
  removeBg: boolean,
): Promise<{ blob: Blob; ext: string; bgFailed: boolean }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / bitmap.width, 800 / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const compressed = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.82),
  );
  if (!compressed) throw new Error("compress");
  if (!removeBg) return { blob: compressed, ext: "jpg", bgFailed: false };
  try {
    const cutout = await Promise.race([
      (async () => {
        const { removeBackground } = await import("@imgly/background-removal");
        return (await removeBackground(compressed)) as Blob;
      })(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("bg-timeout")), 60_000),
      ),
    ]);
    return { blob: cutout, ext: "png", bgFailed: false };
  } catch {
    return { blob: compressed, ext: "jpg", bgFailed: true }; // Caller shows a visible notice.
  }
}

function EditPassDrawer({
  open,
  onClose,
  data,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  data: FutsalPassData;
  onSaved: () => void;
}) {
  const t = useT();
  const [jersey, setJersey] = useState(data.player.jersey_number ?? 10);
  const [position, setPosition] = useState<FutsalPosition>(data.player.futsal_position);
  const [foot, setFoot] = useState<PreferredFoot>(data.player.preferred_foot);
  const [strengths, setStrengths] = useState<StrengthKey[]>(data.player.selected_strengths);
  const [removeBg, setRemoveBg] = useState(true);
  const [photo, setPhoto] = useState<{ path: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      updateFutsalPass({
        data: {
          jersey_number: jersey,
          futsal_position: position,
          preferred_foot: foot,
          selected_strengths: strengths,
          avatar_url: photo?.path ?? null,
        },
      }),
    onSuccess: onSaved,
    onError: (e) => setError(e instanceof Error ? e : new Error("save")),
  });

  function toggleStrength(key: StrengthKey) {
    setStrengths((cur) =>
      cur.includes(key)
        ? cur.filter((s) => s !== key)
        : cur.length >= 4
          ? cur
          : [...cur, key],
    );
  }

  async function onPhoto(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(new Error(t("عکس باید JPG، PNG یا WebP باشد.", "Das Foto muss im Format JPG, PNG oder WebP vorliegen.")));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(new Error(t("حجم عکس باید کمتر از ۸ مگابایت باشد.", "Das Foto darf höchstens 8 MB groß sein.")));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { blob, ext, bgFailed } = await compressImage(file, removeBg);
      const type = (ext === "png" ? "image/png" : "image/jpeg") as "image/jpeg" | "image/png";
      const upload = await getPassUploadUrl({ data: { type, size: blob.size } });
      const res = await fetch(upload.url, {
        method: "PUT",
        headers: { "Content-Type": type },
        body: blob,
      });
      if (!res.ok) throw new Error(t("عکس بارگذاری نشد.", "Das Foto konnte nicht hochgeladen werden."));
      setPhoto({ path: upload.path, preview: URL.createObjectURL(blob) });
      if (bgFailed) {
        setNotice(
          t(
            "حذف پس‌زمینه انجام نشد؛ عکس معمولی انتخاب شد. می‌توانی دوباره تلاش کنی یا همین را ذخیره کنی.",
            "Hintergrund konnte nicht entfernt werden; das normale Foto wurde ausgewählt. Du kannst es erneut versuchen oder so speichern.",
          ),
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error(t("بارگذاری انجام نشد.", "Der Upload ist fehlgeschlagen.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("ویرایش فوتسال پاس", "Futsal-Pass bearbeiten")}>
      <div className="futsal-pass-edit-form">
        {photo && (
          <img src={photo.preview} alt={t("عکس انتخاب‌شده", "Ausgewähltes Foto")} className="futsal-pass-edit-preview" />
        )}
        <label className="futsal-pass-upload">
          <Upload size={16} />
          {busy ? t("در حال بارگذاری…", "Wird hochgeladen…") : t("انتخاب عکس", "Foto auswählen")}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onPhoto(f);
            }}
          />
        </label>
        <label className="futsal-pass-check">
          <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
          {t("حذف پس‌زمینه (برش پوستر)", "Hintergrund entfernen (Poster-Ausschnitt)")}
        </label>
        <p className="futsal-pass-hint">
          {t(
            "حذف پس‌زمینه به‌صورت پیش‌فرض روشن است و فقط روی عکس تازه آپلودشده اعمال می‌شود؛ عکس قبلی خودبه‌خود بریده نمی‌شود.",
            "Hintergrund entfernen ist standardmäßig an und gilt nur für ein neu hochgeladenes Foto; das alte Foto wird nicht automatisch freigestellt.",
          )}
        </p>

        <label className="futsal-pass-field">
          <span>{t("شماره پیراهن", "Trikotnummer")}</span>
          <input
            type="number"
            min={1}
            max={99}
            value={jersey}
            onChange={(e) => setJersey(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
          />
        </label>
        <label className="futsal-pass-field">
          <span>{t("پست فوتسال", "Futsal-Position")}</span>
          <select value={position} onChange={(e) => setPosition(e.target.value as FutsalPosition)}>
            {FUTSAL_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {positionLabel(p, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="futsal-pass-field">
          <span>{t("پای برتر", "Starker Fuß")}</span>
          <select value={foot} onChange={(e) => setFoot(e.target.value as PreferredFoot)}>
            {PREFERRED_FEET.map((f) => (
              <option key={f} value={f}>
                {footLabel(f, t)}
              </option>
            ))}
          </select>
        </label>

        <div className="futsal-pass-field">
          <span>
            {t("توانایی‌ها", "Stärken")} ({fa(strengths.length)}/4)
          </span>
          <div className="futsal-pass-strength-picker">
            {STRENGTH_KEYS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggleStrength(s)}
                className={`futsal-pass-chip${strengths.includes(s) ? " active" : ""}`}
                style={strengths.includes(s) ? { borderColor: STRENGTH_COLORS[s], color: STRENGTH_COLORS[s] } : undefined}
              >
                {strengths.includes(s) && <Check size={14} />}
                {skillLabel(s, t)}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <p className="futsal-pass-notice" role="status">
            {notice}
          </p>
        )}
        <ActionError error={error} />
        <div className="futsal-pass-edit-actions">
          <Button variant="outline" onClick={onClose}>
            <X size={16} />
            {t("لغو", "Abbrechen")}
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || busy}>
            {save.isPending ? <Loader2 className="spinner" /> : <Check size={16} />}
            {t("ذخیره تغییرات", "Änderungen speichern")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function FutsalPassPage() {
  const { data } = useSuspenseQuery(teamOptions);
  return <FutsalPassCard playerId={data.me.id} />;
}

export function FutsalPassTeammatePage({ playerId }: { playerId: string }) {
  const t = useT();
  const { data, error } = useQuery(passOptions(playerId));
  if (error)
    return (
      <div className="futsal-pass">
        <div className="futsal-pass-form">
          <p>{localizeError(error instanceof Error ? error : null) ?? t("بازیکن پیدا نشد.", "Spieler:in nicht gefunden.")}</p>
          <Link to="/overview" className="futsal-pass-back-link">
            {t("بازگشت به خانه تیم", "Zurück zur Startseite")}
          </Link>
        </div>
      </div>
    );
  if (!data) return null;
  return <FutsalPassCard playerId={playerId} />;
}
