import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ChevronLeft,
  Loader2,
  MessageCircle,
  Pencil,
  Star,
  TrendingUp,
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
  deletePassUpload,
  getPassUploadUrl,
  getPublicFutsalPass,
  toggleEndorsement,
  updateFutsalPass,
  type FutsalPassData,
  type PublicFutsalPassData,
  type FutsalPosition,
  type PreferredFoot,
  type StrengthKey,
} from "@/lib/team/pass";

const SKILL_LABEL: Record<StrengthKey, [string, string]> = {
  teamwork: ["کار تیمی", "Teamgeist"],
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
  pivot: ["راس", "Pivot"],
};

const FOOT_LABEL: Record<PreferredFoot, [string, string]> = {
  right: ["راست", "Rechts"],
  left: ["چپ", "Links"],
  both: ["هر دو", "Beide"],
};

// Bilingual EN/FA labels shown on the card itself (mockup design),
// regardless of the app language. Data keys are unchanged.
const SKILL_ENFA: Record<StrengthKey, string> = {
  teamwork: "Teamwork / کار تیمی",
  shooting: "Shooting / شوت‌زنی",
  passing: "Passing / پاسکاری",
  dribbling: "Dribbling / دریبل",
  defense: "Defense / دفاع",
  speed: "Speed / سرعت",
  stamina: "Stamina / استقامت",
};

const POSITION_ENFA: Record<FutsalPosition, string> = {
  goalkeeper: "GOALKEEPER / دروازه‌بان",
  defender: "DEFENDER / مدافع",
  winger: "WINGER / بال کناری",
  pivot: "PIVOT / راس",
};

const FOOT_EN: Record<PreferredFoot, string> = {
  right: "RIGHT",
  left: "LEFT",
  both: "BOTH",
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

// Normalized card data for both the member view and the public guest view.
type PassViewData = {
  player: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    isCutout: boolean;
    jersey_number: number | null;
    futsal_position: FutsalPosition;
    preferred_foot: PreferredFoot;
  };
  goals: number;
  matches: number;
  goalsPerMatch: string;
  form: FutsalPassData["form"];
  endorsements: { skill: StrengthKey; count: number; mine: boolean }[];
  totalEndorsements: number;
};

function toViewData(data: FutsalPassData): PassViewData {
  return {
    ...data,
    player: {
      ...data.player,
      isCutout: !!data.player.avatar_path && /\.png$/i.test(data.player.avatar_path),
    },
  };
}

function publicToViewData(data: PublicFutsalPassData): PassViewData {
  return {
    ...data,
    endorsements: data.endorsements.map((e) => ({ ...e, mine: false })),
  };
}

export function FutsalPassCard({ playerId }: { playerId: string }) {
  const { data } = useSuspenseQuery(passOptions(playerId));
  return (
    <FutsalPassCardView
      playerId={playerId}
      data={toViewData(data)}
      memberData={data}
      isOwner={data.meId === data.player.id}
      guest={false}
    />
  );
}

// Public guest card (WhatsApp share link): read-only, no login needed.
export function FutsalPassPublicPage({ playerId }: { playerId: string }) {
  const t = useT();
  const { data, error } = useQuery({
    queryKey: ["pass-public", playerId],
    queryFn: () => getPublicFutsalPass({ data: { playerId } }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  if (error)
    return (
      <div className="futsal-pass">
        <div className="futsal-pass-form">
          <p>
            {localizeError(error instanceof Error ? error : null) ??
              t("بازیکن پیدا نشد.", "Spieler:in nicht gefunden.")}
          </p>
          <Link to="/" className="futsal-pass-back-link">
            {t("بازگشت به خانه", "Zur Startseite")}
          </Link>
        </div>
      </div>
    );
  if (!data) return <PassLoading />;
  return (
    <FutsalPassCardView
      playerId={playerId}
      data={publicToViewData(data)}
      isOwner={false}
      guest
    />
  );
}

function FutsalPassCardView({
  playerId,
  data,
  memberData,
  isOwner,
  guest,
}: {
  playerId: string;
  data: PassViewData;
  memberData?: FutsalPassData;
  isOwner: boolean;
  guest: boolean;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const goldAura = data.form.wins >= 3 || data.form.goalsLast5 >= 5;
  const isCutout = data.player.isCutout;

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
    const url = `${origin}/p/${data.player.id}`;
    const msg = t(
      `فوتسال پاس ${data.player.full_name} — ${data.goals} گل در ${data.matches} بازی. ببین: ${url}`,
      `Futsal-Pass von ${data.player.full_name} — ${data.goals} Tore in ${data.matches} Spielen. Ansehen: ${url}`,
    );
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  }

  const starsFilled = Math.min(5, Math.max(0, Math.ceil(data.totalEndorsements / 4)));
  const maxEndorse = Math.max(1, ...data.endorsements.map((e) => e.count));
  const skillPct = (count: number) => (count === 0 ? 0 : Math.round((count / maxEndorse) * 100));

  return (
    <div className="futsal-pass">
      <div className="futsal-pass-inner">
        <header className="futsal-pass-header">
          <Link
            to={guest ? "/" : "/overview"}
            className="futsal-pass-back"
            aria-label={t("بازگشت", "Zurück")}
          >
            <ChevronLeft size={20} />
          </Link>
          <div className="futsal-pass-title">
            <strong>{data.player.full_name.toUpperCase()}</strong>
            <span className="futsal-pass-subtitle">FUTSAL PASS</span>
          </div>
          <button
            type="button"
            onClick={shareWhatsApp}
            className="futsal-pass-share whatsapp"
            aria-label={t("اشتراک در واتساپ", "Über WhatsApp teilen")}
          >
            <MessageCircle size={19} />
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
              <span className="futsal-pass-jersey" dir="ltr">
                #{data.player.jersey_number ?? "—"} •
              </span>
              <span className="futsal-pass-position">
                {POSITION_ENFA[data.player.futsal_position]}
              </span>
            </div>

            <div className="futsal-pass-grid">
              <StatCard color="#38BDF8" labelEn="Goals" labelFa="گل‌ها" value={String(data.goals)} />
              <StatCard color="#34D399" labelEn="Matches" labelFa="بازی‌ها" value={String(data.matches)} />
              <StatCard
                color="#A78BFA"
                labelEn="Goals/Match"
                labelFa="میانگین گل"
                value={data.goalsPerMatch}
                dir="ltr"
              />
              <StatCard
                color="#FB923C"
                labelEn="Preferred Foot"
                labelFa="پای تخصصی"
                value={FOOT_EN[data.player.preferred_foot]}
              />
            </div>

            <div className="futsal-pass-skills">
              {data.endorsements.map((e) => {
                const interactive = !isOwner && !guest;
                return (
                  <div
                    key={e.skill}
                    role={interactive ? "button" : undefined}
                    tabIndex={interactive ? 0 : undefined}
                    onClick={() => {
                      if (interactive && !endorse.isPending) endorse.mutate(e.skill);
                    }}
                    onKeyDown={(ev) => {
                      if (interactive && (ev.key === "Enter" || ev.key === " ") && !endorse.isPending) {
                        ev.preventDefault();
                        endorse.mutate(e.skill);
                      }
                    }}
                    className={`futsal-pass-skill${interactive ? " interactive" : ""}${e.mine ? " endorsed" : ""}`}
                    title={
                      interactive
                        ? t("برای تایید این مهارت لمس کنید", "Tippen zum Bestätigen")
                        : undefined
                    }
                  >
                    <div className="futsal-pass-skill-top">
                      <span className="futsal-pass-skill-name">
                        {SKILL_ENFA[e.skill]}
                        {e.mine && <Check size={12} className="futsal-pass-skill-check" />}
                      </span>
                      <span className="futsal-pass-skill-meta" dir="ltr">
                        <span
                          className="futsal-pass-skill-pct"
                          style={{ color: STRENGTH_COLORS[e.skill] }}
                        >
                          +{skillPct(e.count)}%
                        </span>
                        <span
                          className="futsal-pass-skill-count"
                          style={{
                            color: STRENGTH_COLORS[e.skill],
                            borderColor: STRENGTH_COLORS[e.skill],
                          }}
                          aria-label={t(
                            `${e.count} تایید`,
                            `${e.count} Bestätigungen`,
                          )}
                        >
                          +{e.count}
                        </span>
                      </span>
                    </div>
                    <div className="futsal-pass-bar" dir="ltr">
                      <div
                        style={{
                          width: `${e.count > 0 ? Math.max(8, skillPct(e.count)) : 4}%`,
                          background: STRENGTH_COLORS[e.skill],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="futsal-pass-rating">
              <div className="futsal-pass-rating-info">
                <span className="futsal-pass-rating-label" dir="ltr">
                  <strong className="futsal-pass-rating-score">
                    {data.totalEndorsements}
                  </strong>{" "}
                  Endorsements
                </span>
                <span className="futsal-pass-rating-fa">تأییدها</span>
              </div>
              <div className="futsal-pass-stars" dir="ltr">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star
                    key={i}
                    size={13}
                    fill={i < starsFilled ? "#FBBF24" : "none"}
                    color="#FBBF24"
                  />
                ))}
              </div>
            </div>

            <div className="futsal-pass-form">
              <div className="futsal-pass-form-head">
                <span>LAST 5 MATCHES</span>
                <span>۵ بازی آخر</span>
              </div>
              {data.form.results.length > 0 ? (
                <>
                  <div className="futsal-pass-badges" dir="ltr">
                    {data.form.results.map((r, i) => (
                      <span
                        key={i}
                        className={`futsal-pass-badge ${r === "W" ? "win" : r === "D" ? "draw" : "loss"}`}
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                  <div className="futsal-pass-form-rows">
                    <div>
                      <span>Last 5 Matches:</span>
                      <strong dir="ltr">
                        <span className="futsal-pass-form-w">{data.form.wins}W</span>{" "}
                        <span className="futsal-pass-form-d">{data.form.draws}D</span>{" "}
                        <span className="futsal-pass-form-l">{data.form.losses}L</span>
                      </strong>
                    </div>
                    <div>
                      <span>Goals in Last 5:</span>
                      <strong className="futsal-pass-form-goals">
                        {fa(data.form.goalsLast5)} گل
                      </strong>
                    </div>
                    <div>
                      <span>Current Form:</span>
                      <strong className="futsal-pass-form-good">
                        {data.form.wins >= 3
                          ? "Excellent / عالی"
                          : data.form.wins >= 1
                            ? "Good / خوب"
                            : "—"}
                        <TrendingUp size={13} />
                      </strong>
                    </div>
                  </div>
                </>
              ) : (
                <p className="futsal-pass-form-empty">
                  {data.matches > 0
                    ? "No timer form yet / هنوز فرم تایمری نیست"
                    : "No matches yet / هنوز بازی نیست"}
                </p>
              )}
            </div>

            {isOwner && (
              <button type="button" className="futsal-pass-edit" onClick={() => setEditOpen(true)}>
                <Pencil size={14} />
                <span>Edit Pass / ویرایش کارت</span>
              </button>
            )}
          </div>
        </div>

        {isOwner && memberData && (
          <EditPassDrawer
            open={editOpen}
            onClose={() => setEditOpen(false)}
            data={memberData}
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
  labelEn,
  labelFa,
  value,
  dir,
}: {
  color: string;
  labelEn: string;
  labelFa: string;
  value: string;
  dir?: "ltr";
}) {
  return (
    <div className="futsal-pass-stat">
      <strong style={{ color }} dir={dir}>
        {value}
      </strong>
      <span>{labelEn}</span>
      <span className="futsal-pass-stat-fa">{labelFa}</span>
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
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, px: 0, py: 0, sx: 50, sy: 50 });
  // 3D motion is ON by default; the toggle button below can turn it off and
  // that choice is remembered on this device.
  const [gyroOn, setGyroOn] = useState(true);
  const [gyroAvailable, setGyroAvailable] = useState(false);
  const gyroPermitted = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") return;
    if (navigator.maxTouchPoints > 0) setGyroAvailable(true);
    try {
      if (window.localStorage.getItem("futsal-pass-gyro") === "off") setGyroOn(false);
    } catch {
      // Storage unavailable — keep the default (on).
    }
    const doe = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    // No permission API (Android/desktop): sensor events flow right away.
    if (typeof doe.requestPermission !== "function") gyroPermitted.current = true;
  }, []);

  function persistGyro(on: boolean) {
    try {
      window.localStorage.setItem("futsal-pass-gyro", on ? "on" : "off");
    } catch {
      // Ignore storage failures; the toggle still works for this visit.
    }
  }

  // Gyro tilt while enabled and this page is open. Events are coalesced to
  // one state update per animation frame, paused while the tab is hidden,
  // and skipped entirely when the user prefers reduced motion. On iOS the
  // sensor only starts after permission, requested on the first tap.
  useEffect(() => {
    if (!gyroOn || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let pending: DeviceOrientationEvent | null = null;
    const apply = () => {
      raf = 0;
      const e = pending;
      pending = null;
      if (!e || e.gamma == null || e.beta == null || document.hidden) return;
      const rx = Math.max(-12, Math.min(12, (e.beta - 45) / 3.5));
      const ry = Math.max(-14, Math.min(14, e.gamma / 3.5));
      setTilt({
        rx,
        ry,
        px: -ry * 0.85,
        py: -rx * 0.65,
        sx: 50 + e.gamma * 1.2,
        sy: 50 + (e.beta - 45) * 1.2,
      });
    };
    const handler = (e: DeviceOrientationEvent) => {
      pending = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("deviceorientation", handler);
    return () => {
      window.removeEventListener("deviceorientation", handler);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gyroOn]);

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || !gyroOn) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    const rx = (0.5 - ny) * 16;
    const ry = (nx - 0.5) * 18;
    setTilt({
      rx,
      ry,
      px: -ry * 0.85,
      py: -rx * 0.65,
      sx: nx * 100,
      sy: ny * 100,
    });
  }

  function resetTilt() {
    setTilt({ rx: 0, ry: 0, px: 0, py: 0, sx: 50, sy: 50 });
  }

  async function requestGyroPermission() {
    if (gyroPermitted.current) return;
    try {
      const doe = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<string>;
      };
      if (typeof doe.requestPermission === "function") {
        const res = await doe.requestPermission();
        if (res === "granted") gyroPermitted.current = true;
      } else {
        gyroPermitted.current = true;
      }
    } catch {
      // Permission denied/unavailable — pointer tilt still works.
    }
  }

  async function toggleGyro() {
    if (gyroOn) {
      setGyroOn(false);
      persistGyro(false);
      resetTilt();
    } else {
      setGyroOn(true);
      persistGyro(true);
      await requestGyroPermission();
    }
  }

  return (
    <div className="futsal-pass-portrait-wrap">
      <div
        ref={ref}
        className={`futsal-pass-portrait${goldAura ? " gold" : ""}`}
        style={{
          transform: `perspective(950px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          ["--sheen-x" as string]: `${tilt.sx}%`,
          ["--sheen-y" as string]: `${tilt.sy}%`,
        }}
        onPointerMove={onPointerMove}
        onPointerLeave={resetTilt}
        onPointerDown={() => {
          if (gyroOn) void requestGyroPermission();
        }}
      >
        <div className="futsal-pass-shield" aria-hidden="true">
          <svg viewBox="0 0 180 360" fill="none" preserveAspectRatio="xMidYMid meet">
            <defs>
              <linearGradient id="shieldFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.20" />
                <stop offset="38%" stopColor="#10B981" stopOpacity="0.13" />
                <stop offset="72%" stopColor="#0F766E" stopOpacity="0.09" />
                <stop offset="100%" stopColor="#070B14" stopOpacity="0.05" />
              </linearGradient>
              <linearGradient id="shieldStroke" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.9" />
                <stop offset="38%" stopColor="#F59E0B" stopOpacity="0.62" />
                <stop offset="72%" stopColor="#2DD4BF" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.42" />
              </linearGradient>
            </defs>
            <path
              d="M90 6 L146 22 Q170 29 170 58 V252 Q170 302 129 334 Q103 354 90 354 Q77 354 51 334 Q10 302 10 252 V58 Q10 29 34 22 Z"
              fill="url(#shieldFill)"
              stroke="url(#shieldStroke)"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path
              d="M90 16 L142 31 Q161 37 161 60 V248 Q161 292 124 322 Q101 341 90 341 Q79 341 56 322 Q19 292 19 248 V60 Q19 37 38 31 Z"
              fill="none"
              stroke="url(#shieldStroke)"
              strokeOpacity="0.24"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
            <circle cx="42" cy="66" r="1.4" fill="#FDE68A" opacity="0.75" />
            <circle cx="138" cy="56" r="1.1" fill="#FDE68A" opacity="0.65" />
            <circle cx="132" cy="176" r="1" fill="#A7F3D0" opacity="0.6" />
            <circle cx="38" cy="220" r="1" fill="#A7F3D0" opacity="0.5" />
            <circle cx="106" cy="32" r="0.9" fill="#FFFFFF" opacity="0.7" />
          </svg>
        </div>

        <div className="futsal-pass-glow" aria-hidden="true" />
        <div className="futsal-pass-floor-shadow" aria-hidden="true" />

        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name}
            className={isCutout ? "futsal-pass-photo cutout" : "futsal-pass-photo"}
            style={{
              transform: `translate3d(${tilt.px}px, ${tilt.py}px, 38px) scale(1.03)`,
            }}
          />
        ) : (
          <div
            className="futsal-pass-silhouette"
            aria-hidden="true"
            style={{ transform: `translate3d(${tilt.px}px, ${tilt.py}px, 32px)` }}
          >
            <UserRound size={100} />
          </div>
        )}

        {!isCutout && avatarUrl && <div className="futsal-pass-fade" aria-hidden="true" />}
        <div className="futsal-pass-sheen" aria-hidden="true" />
      </div>

      {gyroAvailable && (
        <button
          type="button"
          className="futsal-pass-gyro"
          onClick={toggleGyro}
          aria-pressed={gyroOn}
        >
          {gyroOn
            ? t("حرکت سه‌بعدی: روشن", "3D-Bewegung: An")
            : t("حرکت سه‌بعدی: خاموش", "3D-Bewegung: Aus")}
        </button>
      )}
    </div>
  );
}

async function resizeToJpeg(file: File, maxW: number, maxH: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.88),
  );
  if (!blob) throw new Error("compress");
  return blob;
}

async function cutoutWithTimeout(
  input: Blob,
  model: "medium" | "small",
  device: "cpu" | undefined,
  timeoutMs: number,
): Promise<Blob> {
  return Promise.race([
    (async () => {
      const { removeBackground } = await import("@imgly/background-removal");
      return (await removeBackground(input, {
        model,
        ...(device ? { device } : {}),
        output: { format: "image/png", quality: 0.92 },
      })) as Blob;
    })(),
    new Promise<never>((_resolve, reject) =>
      setTimeout(() => reject(new Error("bg-timeout")), timeoutMs),
    ),
  ]);
}

// Bounding box of pixels with alpha above the threshold (ignores the faint
// halo the cutout model leaves around the figure). Null = fully transparent.
function alphaBBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 12,
): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[(row + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

// Cutout PNGs keep the source frame, so a person who stood small or off-centre
// in the photo stays tiny at the bottom of the shield with empty space above.
// Trim the transparent borders (keeping a small padding) so the figure itself
// fills the shield. Throws on a fully transparent/corrupt result so the caller
// falls back / shows the visible notice instead of saving an empty photo.
async function trimTransparent(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, 0, 0);
    // Input is at most 600x950, so a full alpha scan is cheap even on iPhone.
    const box = alphaBBox(ctx.getImageData(0, 0, width, height).data, width, height);
    if (!box) throw new Error("bg-empty");

    const boxW = box.x1 - box.x0 + 1;
    const boxH = box.y1 - box.y0 + 1;
    // Figure already fills the frame: keep the original PNG untouched.
    if (boxW >= width * 0.98 && boxH >= height * 0.98) return blob;

    const padX = Math.round(boxW * 0.03);
    const padY = Math.round(boxH * 0.03);
    const sx = Math.max(0, box.x0 - padX);
    const sy = Math.max(0, box.y0 - padY);
    const sw = Math.min(width - sx, boxW + padX * 2);
    const sh = Math.min(height - sy, boxH + padY * 2);

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const outCtx = out.getContext("2d");
    if (!outCtx) throw new Error("canvas");
    outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const trimmed = await new Promise<Blob | null>((resolve) =>
      out.toBlob(resolve, "image/png"),
    );
    if (!trimmed) throw new Error("compress");
    return trimmed;
  } finally {
    bitmap.close();
  }
}

// Moderate HD composite: the AI model still runs on the phone-confirmed
// 600x950 (medium) / 480x760 (small fallback) input, but its alpha mask is
// applied to a somewhat larger copy of the original photo (max 720x1140), so
// face/clothing detail survives better on Retina displays without the memory
// and PNG-size cost of the Word doc's 960x1500 + full sharpen-kernel pass.
// A mild contrast/saturation lift replaces the aggressive sharpening, which
// tends to add halos and noise around cutout edges. Throws on an empty mask
// so the caller shows the visible notice instead of saving a blank/full photo.
async function compositeHdCutout(file: File, maskBlob: Blob): Promise<Blob> {
  const [bitmap, maskBitmap] = await Promise.all([
    createImageBitmap(file),
    createImageBitmap(maskBlob),
  ]);
  try {
    const scale = Math.min(1, 720 / bitmap.width, 1140 / bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = width;
    maskCanvas.height = height;
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) throw new Error("canvas");
    maskCtx.imageSmoothingEnabled = true;
    maskCtx.imageSmoothingQuality = "high";
    maskCtx.drawImage(maskBitmap, 0, 0, width, height);

    const src = ctx.getImageData(0, 0, width, height);
    const mask = maskCtx.getImageData(0, 0, width, height).data;
    const data = src.data;
    const contrast = 1.05;
    const intercept = 128 * (1 - contrast);
    const saturation = 1.04;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = mask[i + 3] ?? 0;
      data[i + 3] = alpha;
      if (alpha <= 12) {
        // Clear colour under transparent pixels to avoid edge halos.
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        continue;
      }
      const r = data[i]! * contrast + intercept;
      const g = data[i + 1]! * contrast + intercept;
      const b = data[i + 2]! * contrast + intercept;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      data[i] = gray + (r - gray) * saturation;
      data[i + 1] = gray + (g - gray) * saturation;
      data[i + 2] = gray + (b - gray) * saturation;
    }
    ctx.putImageData(src, 0, 0);

    const box = alphaBBox(data, width, height);
    if (!box) throw new Error("bg-empty");
    const boxW = box.x1 - box.x0 + 1;
    const boxH = box.y1 - box.y0 + 1;
    const padX = Math.round(boxW * 0.03);
    const padY = Math.round(boxH * 0.03);
    const sx = Math.max(0, box.x0 - padX);
    const sy = Math.max(0, box.y0 - padY);
    const sw = Math.min(width - sx, boxW + padX * 2);
    const sh = Math.min(height - sy, boxH + padY * 2);

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const outCtx = out.getContext("2d");
    if (!outCtx) throw new Error("canvas");
    outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    let blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("compress");

    // Storage/bandwidth guard: an unusually large PNG is redrawn at the
    // previous 600x950 cap instead of uploading several megabytes.
    if (blob.size > 3.5 * 1024 * 1024 && (sw > 600 || sh > 950)) {
      const downScale = Math.min(600 / sw, 950 / sh);
      const down = document.createElement("canvas");
      down.width = Math.max(1, Math.round(sw * downScale));
      down.height = Math.max(1, Math.round(sh * downScale));
      const downCtx = down.getContext("2d");
      if (downCtx) {
        downCtx.imageSmoothingEnabled = true;
        downCtx.imageSmoothingQuality = "high";
        downCtx.drawImage(out, 0, 0, down.width, down.height);
        const smaller = await new Promise<Blob | null>((resolve) =>
          down.toBlob(resolve, "image/png"),
        );
        if (smaller && smaller.size < blob.size) blob = smaller;
      }
    }
    return blob;
  } finally {
    bitmap.close();
    maskBitmap.close();
  }
}

// HD composite first; if that step itself fails, keep the already-working
// plain trimmed cutout rather than losing a successful background removal.
// An empty mask still throws through trimTransparent -> visible notice.
async function finalizeCutout(file: File, cutout: Blob): Promise<Blob> {
  try {
    return await compositeHdCutout(file, cutout);
  } catch {
    return trimTransparent(cutout);
  }
}

async function compressImage(file: File, removeBg: boolean): Promise<{ blob: Blob; ext: string; bgFailed: boolean }> {
  const compressed = await resizeToJpeg(file, 600, 950);
  if (!removeBg) return { blob: compressed, ext: "jpg", bgFailed: false };

  try {
    // Medium model first: it is phone-confirmed working and gives the cleanest edges.
    const cutout = await cutoutWithTimeout(compressed, "medium", undefined, 45_000);
    return { blob: await finalizeCutout(file, cutout), ext: "png", bgFailed: false };
  } catch (err) {
    // A timeout does not cancel the running model, so do not start a second
    // model on top of it (memory pressure on iOS). Show the notice instead.
    if (err instanceof Error && err.message === "bg-timeout") {
      return { blob: compressed, ext: "jpg", bgFailed: true };
    }
    try {
      // Fallback for weaker phones: small model on CPU with a smaller input.
      const smaller = await resizeToJpeg(file, 480, 760);
      const cutout = await cutoutWithTimeout(smaller, "small", "cpu", 45_000);
      return { blob: await finalizeCutout(file, cutout), ext: "png", bgFailed: false };
    } catch {
      return { blob: compressed, ext: "jpg", bgFailed: true }; // Caller shows a visible notice.
    }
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

  useEffect(() => {
    return () => {
      if (photo?.preview) URL.revokeObjectURL(photo.preview);
    };
  }, [photo]);

  // Fresh drawer each time it opens: no stale notice/error from last time.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
    if (open) {
      setNotice(null);
      setError(null);
    }
  }, [open]);

  // The photo is uploaded to storage as soon as it is chosen, so closing
  // without saving must delete that unsaved file again (own path only,
  // enforced server-side) and clear the local state.
  function discardUnsavedPhoto() {
    if (!photo) return;
    void deletePassUpload({ data: { path: photo.path } }).catch(() => {});
    setPhoto(null);
  }

  function handleClose() {
    discardUnsavedPhoto();
    setNotice(null);
    setError(null);
    onClose();
  }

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
    onSuccess: () => {
      // Saved photo is now the profile photo: clear state WITHOUT deleting.
      setPhoto(null);
      setNotice(null);
      setError(null);
      onSaved();
    },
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
      setError(new Error(t("عکس باید JPG، PNG یا WebP باشد.", "Das Foto muss JPG, PNG oder WebP sein.")));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(new Error(t("حجم عکس باید کمتر از ۸ مگابایت باشد.", "Maximal 8 MB erlaubt.")));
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
      if (!res.ok) throw new Error(t("عکس بارگذاری نشد.", "Upload fehlgeschlagen."));
      if (!openRef.current) {
        // Drawer was closed while uploading: remove the unsaved file.
        void deletePassUpload({ data: { path: upload.path } }).catch(() => {});
        return;
      }
      if (photo) {
        // Replaced before saving: the earlier upload is orphaned, delete it.
        void deletePassUpload({ data: { path: photo.path } }).catch(() => {});
        if (photo.preview) URL.revokeObjectURL(photo.preview);
      }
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
      setError(e instanceof Error ? e : new Error(t("بارگذاری انجام نشد.", "Upload fehlgeschlagen.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title={t("ویرایش فوتسال پاس", "Futsal-Pass bearbeiten")}>
      <div className="futsal-pass-edit-form">
        {photo && (
          <img
            src={photo.preview}
            alt={t("عکس انتخاب‌شده", "Ausgewähltes Foto")}
            className="futsal-pass-edit-preview"
          />
        )}
        <label className="futsal-pass-upload">
          <Upload size={16} />
          {busy
            ? removeBg
              ? t("در حال برش و بارگذاری…", "Wird freigestellt…")
              : t("در حال بارگذاری…", "Wird hochgeladen…")
            : t("انتخاب عکس سرتاپا", "Ganzkörperfoto wählen")}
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
          {t("حذف پس‌زمینه (برش سه‌بعدی روی سپر)", "Hintergrund entfernen (3D-Ausschnitt)")}
        </label>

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
                style={
                  strengths.includes(s)
                    ? { borderColor: STRENGTH_COLORS[s], color: STRENGTH_COLORS[s] }
                    : undefined
                }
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
          <Button variant="outline" onClick={handleClose}>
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

// Navy placeholder with the card's full height, so the page does not flash
// blank/white or jump while pass data loads on a slow connection.
function PassLoading() {
  const t = useT();
  return (
    <div className="futsal-pass" role="status" aria-label={t("در حال بارگذاری…", "Wird geladen…")}>
      <div
        className="futsal-pass-inner"
        style={{
          minHeight: "70dvh",
          display: "grid",
          placeItems: "center",
          color: "#94a3b8",
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Loader2 size={18} className="spinner" />
          {t("در حال بارگذاری…", "Wird geladen…")}
        </span>
      </div>
    </div>
  );
}

function FutsalPassOwn() {
  const { data } = useSuspenseQuery(teamOptions);
  return <FutsalPassCard playerId={data.me.id} />;
}

export function FutsalPassPage() {
  return (
    <Suspense fallback={<PassLoading />}>
      <FutsalPassOwn />
    </Suspense>
  );
}

export function FutsalPassTeammatePage({ playerId }: { playerId: string }) {
  const t = useT();
  const { data, error } = useQuery(passOptions(playerId));
  if (error)
    return (
      <div className="futsal-pass">
        <div className="futsal-pass-form">
          <p>
            {localizeError(error instanceof Error ? error : null) ??
              t("بازیکن پیدا نشد.", "Spieler:in nicht gefunden.")}
          </p>
          <Link to="/overview" className="futsal-pass-back-link">
            {t("بازگشت به خانه تیم", "Zurück zur Startseite")}
          </Link>
        </div>
      </div>
    );
  if (!data) return <PassLoading />;
  return <FutsalPassCard playerId={playerId} />;
}
