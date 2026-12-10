// ============================================================
// تایمر زنده — بازنویسی کامل (Push 16)
// Rewritten from scratch: one calm page, three views (setup / match /
// summary), all secondary controls behind a single gear button.
// Server logic lives in src/lib/team/timer.ts + functions.ts and is
// untouched — this file only renders it.
// ============================================================
import { useState, useEffect, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  Trophy,
  Flame,
  Plus,
  Minus,
  Settings,
  CheckCircle2,
  RefreshCw,
  Send,
  Check,
  X,
  Undo2,
  Goal as GoalIcon,
  Trash2,
  Lock,
  Radio,
  FlaskConical,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/team/shared";
import { getTimers, timerCommand } from "@/lib/team/functions";
import { startTimerEndAlert, stopTimerEndAlert, triggerHapticFeedback, warmUpTorch } from "@/lib/team/haptics";
import { teamOptions } from "@/lib/team/queries";
import { localizeError, useLang, useT } from "@/lib/team/i18n";
import {
  DRAW,
  remainingAt,
  teamStats,
  topScorers,
  type TimerOp,
} from "@/lib/team/timer";
import { berlinDateKey, roster } from "@/lib/team/rules";

export const Route = createFileRoute("/_team/timer")({
  component: TimerPage,
});

// ------------------------------------------------------------
// صدای سوت — AudioContext فقط با ژست کاربر باز می‌شود تا سوت
// در ۰۰:۰۰ در iOS هم پخش شود. همه‌چیز best-effort است.
// ------------------------------------------------------------
let activeWhistleInterval: ReturnType<typeof setInterval> | null = null;
let activeAudioCtx: AudioContext | null = null;
let unlockedAudioCtx: AudioContext | null = null;

/** Call from the first Start tap (a user gesture) so the 00:00 whistle can play. */
export function unlockAudio() {
  try {
    if (typeof window === "undefined") return;
    if (unlockedAudioCtx && unlockedAudioCtx.state !== "closed") {
      void unlockedAudioCtx.resume().catch(() => {});
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    unlockedAudioCtx = new AudioCtx();
    void unlockedAudioCtx.resume().catch(() => {});
  } catch {
    // Audio unlock is best-effort; the whistle still tries on its own.
  }
}

function stopWhistle() {
  if (activeWhistleInterval) {
    clearInterval(activeWhistleInterval);
    activeWhistleInterval = null;
  }
  // Never close the gesture-unlocked context; it stays warm for the next whistle.
  if (activeAudioCtx && activeAudioCtx !== unlockedAudioCtx) {
    activeAudioCtx.close().catch(() => {});
  }
  activeAudioCtx = null;
}

function playWhistle(loopUntilStopped = false) {
  stopWhistle();
  try {
    // Prefer the context unlocked by the first Start tap; otherwise create one.
    const ctx =
      unlockedAudioCtx && unlockedAudioCtx.state !== "closed"
        ? unlockedAudioCtx
        : new (window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    activeAudioCtx = ctx;
    // A fresh context starts suspended in iOS Safari until a user gesture
    // resumes it — without this the 00:00 whistle stays silent.
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const triggerPattern = () => {
      if (!activeAudioCtx || activeAudioCtx.state === "closed") return;

      const playBlast = (startTime: number, duration: number) => {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const mainGain = ctx.createGain();

        osc.type = "triangle";
        osc.frequency.setValueAtTime(2850, startTime);
        osc.frequency.exponentialRampToValueAtTime(3100, startTime + duration * 0.2);

        lfo.type = "sine";
        lfo.frequency.setValueAtTime(42, startTime);
        lfoGain.gain.setValueAtTime(160, startTime);

        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        mainGain.gain.setValueAtTime(0.001, startTime);
        mainGain.gain.exponentialRampToValueAtTime(0.95, startTime + 0.04);
        mainGain.gain.setValueAtTime(0.95, startTime + duration - 0.08);
        mainGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        osc.connect(mainGain);
        mainGain.connect(ctx.destination);

        osc.start(startTime);
        lfo.start(startTime);
        osc.stop(startTime + duration);
        lfo.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playBlast(now, 0.6);
      playBlast(now + 0.75, 1.4);
    };

    triggerPattern();
    if (loopUntilStopped) {
      activeWhistleInterval = setInterval(triggerPattern, 2500);
    }
  } catch (e) {
    console.error("Audio error:", e);
  }
}

const GAME_NAMES: [string, string][] = [
  ["بازی اول", "Spiel 1"],
  ["بازی دوم", "Spiel 2"],
  ["بازی سوم", "Spiel 3"],
  ["بازی چهارم", "Spiel 4"],
  ["بازی پنجم", "Spiel 5"],
  ["بازی ششم", "Spiel 6"],
  ["بازی هفتم", "Spiel 7"],
  ["بازی هشتم", "Spiel 8"],
  ["بازی نهم", "Spiel 9"],
  ["بازی دهم", "Spiel 10"],
  ["بازی یازدهم", "Spiel 11"],
  ["بازی دوازدهم", "Spiel 12"],
];

// ------------------------------------------------------------
// رنگ تیم‌ها — بر اساس جایگاه، نه نام. تیم ۱ سبز، تیم ۲ قرمز
// (تیم دوم کاربر «تیم قرمز» نام دارد؛ قبلاً آبی نشان داده می‌شد).
// ------------------------------------------------------------
const TEAM_STYLE = [
  {
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
    pill: "bg-emerald-500/10",
    button: "bg-emerald-600 hover:bg-emerald-700",
  },
  {
    dot: "bg-red-500",
    bar: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    pill: "bg-red-500/10",
    button: "bg-red-600 hover:bg-red-700",
  },
] as const;

type View = "auto" | "setup" | "summary" | "match";
type MemberLike = { id: string; full_name: string; jersey_number?: number | null };

// ============================================================
// کامپوننت اصلی
// ============================================================
function TimerPage() {
  const qc = useQueryClient();
  const action = useAction();
  const lang = useLang();
  const t = useT();
  const { data: teamData } = useSuspenseQuery(teamOptions);

  // --- داده زنده: SSE مسیر اصلی است؛ نظرسنجی فقط پشتیبان است و
  // وقتی بازی در حال اجراست کاملاً خاموش می‌شود (شمارش معکوس
  // سمت کاربر از endsAt حساب می‌شود).
  const timersQuery = useQuery({
    queryKey: ["live-timers"],
    queryFn: () => getTimers(),
    refetchInterval: (data) =>
      (data?.timers ?? []).some((x) => x.state?.running) ? false : 3000,
    refetchOnWindowFocus: false,
  });

  const cmd = useMutation({
    mutationFn: (data: Parameters<typeof timerCommand>[0]["data"]) => timerCommand({ data }),
    // لیدربورد از ["team", "timers"] می‌خواند — گل/نتیجه باید آن را هم
    // تازه کند، وگرنه تا ۳۰ ثانیه قدیمی می‌ماند.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["live-timers"] });
      qc.invalidateQueries({ queryKey: ["team", "timers"] });
    },
  });

  const timers = timersQuery.data?.timers ?? [];
  const canControl = timersQuery.data?.canControl ?? false;
  const isAdmin = teamData.me.role === "admin";

  // --- وضعیت محلی
  const [selectedTimerId, setSelectedTimerId] = useState<string | null>(null);
  const [newTimerName, setNewTimerName] = useState("");
  const [showCreateTimer, setShowCreateTimer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useState<View>("auto");
  const [minutesInput, setMinutesInput] = useState(7);
  // پیش‌فرض‌ها با رنگ جایگاه‌ها می‌خوانند: تیم ۱ سبز، تیم ۲ قرمز.
  const [teamInputs, setTeamInputs] = useState(() => [t("تیم سبز", "Team Grün"), t("تیم قرمز", "Team Rot"), "", ""]);
  const [goalPlayerId, setGoalPlayerId] = useState("");
  const [goalTeam, setGoalTeam] = useState("");
  const [goalSearch, setGoalSearch] = useState("");
  // برنده فقط با دکمه جداگانه 🏆 زیر هر تیم انتخاب می‌شود؛ ضربه روی
  // دکمه تیم فقط تیم گل را انتخاب می‌کند ("" = هنوز هیچی، DRAW = مساوی).
  const [winnerTeam, setWinnerTeam] = useState("");
  // شیر یا خط، بازی اول مساوی (فقط ۳ تیم): مدیر با سکه تعیین می‌کند
  // کدام تیم در زمین بماند ("" = هنوز انتخاب نشده).
  const [coinTossStay, setCoinTossStay] = useState("");
  const [guests, setGuests] = useState<{ id: string; name: string }[]>([]);
  const [guestName, setGuestName] = useState("");
  const [guestGoals, setGuestGoals] = useState<Record<string, { team: string; count: number }>>({});
  const [sharedSuccess, setSharedSuccess] = useState(false);
  const [shareTestNotice, setShareTestNotice] = useState(false);
  // قفل محلی +۱ گل: از اولین ضربه تا پایان جهش غیرفعال است تا دو ضربه
  // سریع یک گل را دو بار ثبت نکنند.
  const [scoring, setScoring] = useState(false);
  // نام تایپی کاربر مال خودش است: عوض‌کردن زبان هرگز آن را بازنویسی
  // نمی‌کند — فقط پیش‌فرض‌های دست‌نخورده ترجمه می‌شوند.
  const teamNameEditedRef = useRef([false, false]);

  useEffect(() => {
    setTeamInputs((current) => {
      const next = [...current];
      if (!teamNameEditedRef.current[0] && (current[0] === "تیم سبز" || current[0] === "Team Grün"))
        next[0] = lang === "de" ? "Team Grün" : "تیم سبز";
      if (!teamNameEditedRef.current[1] && (current[1] === "تیم قرمز" || current[1] === "Team Rot"))
        next[1] = lang === "de" ? "Team Rot" : "تیم قرمز";
      return next;
    });
  }, [lang]);

  // --- ساعت: اختلاف ساعت سرور و گوشی فقط یک بار به‌ازای هر دریافت
  // داده حساب می‌شود. حساب دوباره در هر رندر شمارش را بین رفرش‌ها
  // یخ می‌زد و صدم‌ثانیه را ساختگی می‌کرد.
  const [now, setNow] = useState(() => Date.now());
  const [isWhistling, setIsWhistling] = useState(false);
  const prevRunningRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const serverOffsetRef = useRef(0);
  useEffect(() => {
    if (timersQuery.data) serverOffsetRef.current = timersQuery.data.serverNow - Date.now();
  }, [timersQuery.data]);

  const activeTimer = timers.find((x) => x.id === selectedTimerId) ?? timers[0] ?? null;
  const state = activeTimer?.state ?? null;

  const remMs = state ? remainingAt(state, now + serverOffsetRef.current) : 0;
  const isRunning = !!state?.running && remMs > 0;

  // تیک ۱۰۰ میلی‌ثانیه فقط وقتی بازی در حال اجراست — وگرنه صفحه
  // ۱۰ بار در ثانیه برای ساعتی که حرکت نمی‌کند رندر می‌شد.
  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [isRunning]);

  // سوت پایان در ۰۰:۰۰ — فقط وقتی بازی واقعاً در حال دویدن تمام شد.
  useEffect(() => {
    if (prevRunningRef.current && state?.running && remMs === 0) {
      setIsWhistling(true);
      if (activeAudioCtx && activeAudioCtx.state === "suspended") {
        void activeAudioCtx.resume().catch(() => {});
      }
      playWhistle(true);
      startTimerEndAlert();
    }
    prevRunningRef.current = isRunning;
  }, [isRunning, remMs, state?.running]);

  useEffect(() => {
    return () => {
      stopWhistle();
      stopTimerEndAlert();
    };
  }, []);

  // صفحه را موقع بازی روشن نگه دار.
  useEffect(() => {
    let active = true;
    const syncWakeLock = async () => {
      if (!isRunning || document.visibilityState !== "visible") {
        const lock = wakeLockRef.current;
        wakeLockRef.current = null;
        if (lock) await lock.release().catch(() => {});
        return;
      }
      if (!("wakeLock" in navigator) || wakeLockRef.current) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (active) wakeLockRef.current = lock;
        else await lock.release();
      } catch {
        // Wake Lock اختیاری است و مرورگر ممکن است رد کند.
      }
    };
    void syncWakeLock();
    document.addEventListener("visibilitychange", syncWakeLock);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", syncWakeLock);
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) void lock.release().catch(() => {});
    };
  }, [isRunning]);

  // پیش‌فرض تیم گل: تیم اول، مگر اینکه تیم انتخاب‌شده هنوز معتبر باشد.
  useEffect(() => {
    if (state?.teamA && (!goalTeam || (goalTeam !== state.teamA && goalTeam !== state.teamB))) {
      setGoalTeam(state.teamA);
    }
  }, [state?.teamA, state?.teamB, goalTeam]);

  // با ثبت نتیجه یا عوض‌کردن تایمر، انتخاب برنده و گل‌های مهمان
  // بازی قبل نباید به بازی بعد سرایت کنند.
  const historyLength = state?.history.length ?? 0;
  const activeTimerId = activeTimer?.id ?? null;
  useEffect(() => {
    setWinnerTeam("");
    setCoinTossStay("");
    setGuestGoals({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLength, activeTimerId]);

  // قفل +۱ گل را وقتی جهش تمام شد باز کن.
  useEffect(() => {
    if (!cmd.isPending) setScoring(false);
  }, [cmd.isPending]);

  const handleStopWhistle = () => {
    stopWhistle();
    stopTimerEndAlert();
    setIsWhistling(false);
  };

  const runOp = (op: TimerOp) => {
    triggerHapticFeedback();
    if (!activeTimer || !canControl) return;
    handleStopWhistle();
    setSharedSuccess(false);
    cmd.mutate({ kind: "op", id: activeTimer.id, op });
  };

  // شناسه مهمان با randomUUID تا دو مهمان در یک میلی‌ثانیه هم
  // شناسه یکسان نگیرند. مهمان فقط محلی است — عضو واقعی ساخته نمی‌شود.
  const newGuestId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `guest-${crypto.randomUUID()}`
      : `guest-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const addGuest = () => {
    const name = guestName.trim();
    if (!name) return;
    const id = newGuestId();
    setGuests((prev) => [...prev, { id, name }]);
    setGoalPlayerId(id);
    setGuestName("");
  };

  const handleCreateFirstTimer = async () => {
    const name = newTimerName.trim() || t("زمین اصلی", "Hauptplatz");
    try {
      const timerId = await cmd.mutateAsync({ kind: "create", name });
      if (typeof timerId === "string") setSelectedTimerId(timerId);
      setNewTimerName("");
      setShowCreateTimer(false);
    } catch {
      // خطای جهش کنار فرم نشان داده می‌شود.
    }
  };

  // --- حالت‌های بدون تایمر
  if (timersQuery.isLoading) {
    return (
      <div className="max-w-md mx-auto py-12 text-center text-muted-foreground">
        {t("در حال اتصال به تایمر زنده...", "Verbindung zum Live-Timer wird hergestellt...")}
      </div>
    );
  }

  if (!activeTimer || !state) {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-8 px-4 text-center">
        <div className="bg-card border rounded-2xl p-6 space-y-4 shadow-sm">
          <Radio className="w-10 h-10 text-primary mx-auto animate-pulse" />
          <h1 className="text-xl font-extrabold">{t("تایمر زنده مسابقات", "Live-Spiel-Timer")}</h1>
          <p className="text-sm text-muted-foreground">
            {canControl
              ? t("برای شروع مسابقات امروز، اولین تایمر زمین را بسازید تا همه اعضا به صورت زنده آن را ببینند.", "Erstelle den ersten Platz-Timer, damit alle Teammitglieder die heutigen Spiele live verfolgen können.")
              : t("هنوز تایمری توسط مدیر تیم فعال نشده است. به محض شروع بازی، زمان و نتایج به صورت زنده اینجا نمایش داده می‌شود.", "Der Teamadmin hat noch keinen Timer gestartet. Sobald das Spiel beginnt, werden Zeit und Ergebnisse hier live angezeigt.")}
          </p>
          {cmd.error && <p className="text-sm text-destructive" role="alert">{localizeError(cmd.error)}</p>}
          {canControl && (
            <div className="space-y-2 pt-2">
              <input
                type="text"
                value={newTimerName}
                onChange={(e) => setNewTimerName(e.target.value)}
                placeholder={t("نام تایمر (مثلاً زمین ۱)", "Timername (z. B. Platz 1)")}
                className="w-full h-11 px-3 rounded-xl border bg-background text-sm text-center"
              />
              <Button size="lg" className="w-full h-12 font-bold" disabled={cmd.isPending} onClick={handleCreateFirstTimer}>
                <Plus className="w-5 h-5" />
                {t("ساخت تایمر زنده", "Live-Timer erstellen")}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- داده‌های مشتق‌شده (بعد از اینکه state حتماً هست)
  const approvedMembers = teamData.members.filter((m) => m.status === "approved");
  const isConfigured = state.teams.length >= 2;
  const effectiveView: Exclude<View, "auto"> = view === "auto" ? (isConfigured ? "match" : "setup") : view;

  const totalSeconds = Math.ceil(remMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const centis = Math.floor((remMs % 1000) / 10);
  const formattedTime = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const currentMatchIndex = state.history.length;
  const currentMatchLabel =
    currentMatchIndex < GAME_NAMES.length
      ? t(...GAME_NAMES[currentMatchIndex]!)
      : `${t("بازی", "Spiel")} ${currentMatchIndex + 1}`;

  const stats = teamStats(state);
  const scorers = topScorers(state);
  const recentScorerIds = [...new Set([...state.goals].reverse().map((g) => g.userId))].slice(0, 3);
  const topWinsTeam = stats[0];
  const topStreakTeam = [...stats].sort((a, b) => b.maxStreak - a.maxStreak)[0];

  // لیست گلزن: اول حاضرین امروز (به وقت برلین، ذخیره هم حساب است)،
  // بعد بقیه اعضا. اگر کسی «حاضر» نگفته باشد، همه اعضا می‌آیند.
  // این بلوک باید بالای filteredMembers بماند (TDZ).
  const todayKey = berlinDateKey(Date.now());
  const todaysMatches = teamData.matches.filter((m) => berlinDateKey(m.starts_at) === todayKey);
  const presentIds = new Set(
    todaysMatches.flatMap((m) => {
      const r = roster(m);
      return [...r.players, ...r.waitlist].map((p) => p.user_id);
    }),
  );
  const orderedMembers = presentIds.size
    ? [
        ...approvedMembers.filter((m) => presentIds.has(m.id)),
        ...approvedMembers.filter((m) => !presentIds.has(m.id)),
      ]
    : approvedMembers;
  // تکراری‌زدایی با id: یک نفر هرگز دو بار دیده نمی‌شود.
  const scorerMembers = [...new Map(orderedMembers.map((m) => [m.id, m])).values()];
  // دو عضو واقعی با یک نام (مثلاً دو Shadab) می‌مانند؛ با شماره پیراهن،
  // وگرنه با تکه کوتاهی از id، از هم جدا می‌شوند.
  const nameCounts = new Map<string, number>();
  for (const m of scorerMembers) nameCounts.set(m.full_name, (nameCounts.get(m.full_name) ?? 0) + 1);
  const scorerLabel = (m: MemberLike) => {
    const suffix =
      m.jersey_number != null
        ? ` · ${m.jersey_number}`
        : (nameCounts.get(m.full_name) ?? 0) > 1
          ? ` · ${m.id.slice(0, 4)}`
          : "";
    return `${m.full_name}${suffix}`;
  };
  // جستجو بدون حساسیت به بزرگی حروف و با نرمال‌سازی عربی/فارسی.
  const normalizeSearch = (s: string) =>
    s
      .toLowerCase()
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ی")
      .replace(/ة/g, "ه")
      .replace(/ك/g, "ک")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ی");
  const guestList = guests.filter(
    (g) => !goalSearch.trim() || normalizeSearch(g.name).includes(normalizeSearch(goalSearch.trim())),
  );
  const filteredMembers = goalSearch.trim()
    ? scorerMembers.filter((m) => normalizeSearch(m.full_name).includes(normalizeSearch(goalSearch.trim())))
    : scorerMembers;

  const testMode = !!state.testMode;
  const goalsA =
    state.goals.filter((g) => g.team === state.teamA).length +
    Object.values(guestGoals)
      .filter((g) => g.team === state.teamA)
      .reduce((n, g) => n + g.count, 0);
  const goalsB =
    state.goals.filter((g) => g.team === state.teamB).length +
    Object.values(guestGoals)
      .filter((g) => g.team === state.teamB)
      .reduce((n, g) => n + g.count, 0);
  const winnerName = winnerTeam === DRAW ? null : winnerTeam || null;
  // شیر یا خط، بازی اول مساوی (فقط ۳ تیم): تا مدیر با سکه تعیین نکند
  // کدام تیم بماند، نتیجه ثبت نمی‌شود.
  const firstGameDraw =
    historyLength === 0 && state.teams.length === 3 && winnerTeam === DRAW;
  const needsCoinToss = firstGameDraw && !coinTossStay;

  // پیام بعد از ثبت نتیجه: برنده می‌ماند و با چه کسی بازی بعد را دارد.
  // فقط وقتی بازی بعدی هنوز شروع نشده نشان داده می‌شود.
  const lastGame = state.history[state.history.length - 1] ?? null;
  const nextGameFresh =
    state.history.length > 0 && !isRunning && remMs >= state.minutes * 60_000 && state.goals.length === 0;

  const handleShareToWall = async () => {
    if (state.history.length === 0 || action.isPending) return;
    // نتایج تست هرگز نباید به‌عنوان نتیجه واقعی به رختکن بروند.
    if (testMode) {
      setShareTestNotice(true);
      return;
    }
    setShareTestNotice(false);
    const lines = [
      `📊 ${t("نتایج زنده مسابقات امروز", "Live-Ergebnisse von heute")} (${activeTimer.name} - ${state.history.length} ${t("بازی", "Spiele")}):`,
      `🏆 ${t("بیشترین برد", "Meiste Siege")}: ${topWinsTeam?.team ?? "—"} (${topWinsTeam?.wins ?? 0} ${t("برد", "Siege")})`,
      `🔥 ${t("بیشترین برد متوالی", "Längste Siegesserie")}: ${topStreakTeam?.team ?? "—"} (${topStreakTeam?.maxStreak ?? 0} ${t("برد پشت سر هم", "Siege in Folge")})`,
      ...(scorers.length > 0
        ? [
            `⚽ ${t("بهترین گلزنان", "Top-Torschützen")}: ${scorers
              .slice(0, 3)
              .map((sc) => {
                const name =
                  teamData.members.find((m) => m.id === sc.userId)?.full_name ?? t("بازیکن", "Spieler");
                return `${name} (${sc.goals} ${t("گل", "Tore")})`;
              })
              .join("، ")}`,
          ]
        : []),
      ``,
      t("جدول کامل:", "Vollständige Tabelle:"),
      ...stats.map(
        (s, idx) =>
          `${idx + 1}. ${s.team}: ${s.wins} ${t("برد", "Siege")} | ${s.draws} ${t("مساوی", "Unentschieden")} | ${s.losses} ${t("باخت", "Niederlagen")} (${t("متوالی", "Serie")}: ${s.maxStreak})`,
      ),
    ];
    try {
      await action.mutateAsync({ action: "message", body: lines.join("\n") });
      setSharedSuccess(true);
    } catch {
      // خطا کنار دکمه نشان داده می‌شود.
    }
  };

  // تابع‌های رندر (نه کامپوننت): تعریف کامپوننت داخل صفحه با هر
  // رندر هویت تازه می‌گرفت و دوباره ساخته می‌شد — ورودی متن فوکوس
  // را از دست می‌داد. صدا کردن تابع این مشکل را ندارد.
  const renderTimerSwitcher = () => (
    <div className="w-full flex items-center gap-1.5 overflow-x-auto pb-1">
      {timers.map((x) => (
        <Button
          key={x.id}
          size="sm"
          variant={x.id === activeTimer.id ? "default" : "outline"}
          className="rounded-full text-xs shrink-0 gap-1.5"
          onClick={() => {
            setSelectedTimerId(x.id);
            setView("auto");
          }}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              x.state.running ? "bg-emerald-400 animate-ping" : "bg-muted-foreground/40"
            }`}
          />
          {x.name}
        </Button>
      ))}
      {canControl && timers.length < 10 && (
        <Button
          size="sm"
          variant="ghost"
          className="rounded-full text-xs shrink-0 gap-1"
          onClick={() => setShowCreateTimer(!showCreateTimer)}
        >
          <Plus className="w-3.5 h-3.5" />
          {t("تایمر جدید", "Neuer Timer")}
        </Button>
      )}
    </div>
  );

  const renderCreateTimerForm = () =>
    showCreateTimer && canControl ? (
      <div className="w-full bg-card border rounded-xl p-3 flex gap-2">
        <input
          type="text"
          value={newTimerName}
          onChange={(e) => setNewTimerName(e.target.value)}
          placeholder={t("نام تایمر جدید (مثلاً زمین ۲)", "Neuer Timername (z. B. Platz 2)")}
          className="flex-1 h-9 px-3 rounded-lg border bg-background text-sm"
        />
        <Button size="sm" onClick={handleCreateFirstTimer} disabled={cmd.isPending}>
          {t("ایجاد", "Erstellen")}
        </Button>
      </div>
    ) : null;

  // ============================================================
  // نما ۱: تنظیمات شروع روز
  // ============================================================
  if (effectiveView === "setup") {
    const validTeams = Array.from(new Set(teamInputs.map((x) => x.trim()).filter((x) => x.length > 0)));
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-3 px-4">
        {renderTimerSwitcher()}
        {cmd.error && <p className="text-sm text-destructive" role="alert">{localizeError(cmd.error)}</p>}
        {renderCreateTimerForm()}

        <div className="text-center">
          <h1 className="text-xl font-extrabold">
            {t("تنظیمات روز مسابقه", "Spieleinstellungen")} ({activeTimer.name})
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            {t("در حالت ۴ تیمه، با نتیجه مساوی هر دو تیم خارج شده و ۲ تیم منتظر وارد زمین می‌شوند", "Bei vier Teams verlassen bei einem Unentschieden beide Teams das Feld und die nächsten zwei kommen hinein.")}
          </p>
        </div>

        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="text-sm font-bold text-center">{t("مدت زمان هر بازی (دقیقه)", "Spieldauer (Minuten)")}</div>
          <div className="flex items-center justify-center gap-4">
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              disabled={!canControl}
              onClick={() => setMinutesInput((m) => Math.max(1, m - 1))}
            >
              <Minus className="w-5 h-5" />
            </Button>
            <div className="text-4xl font-black text-primary w-20 text-center">{minutesInput}</div>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              disabled={!canControl}
              onClick={() => setMinutesInput((m) => Math.min(60, m + 1))}
            >
              <Plus className="w-5 h-5" />
            </Button>
          </div>
          <div className="flex justify-center gap-2 pt-1">
            {[5, 7, 8, 10].map((preset) => (
              <Button
                key={preset}
                size="sm"
                disabled={!canControl}
                variant={minutesInput === preset ? "default" : "secondary"}
                onClick={() => setMinutesInput(preset)}
              >
                {preset} {t("دقیقه", "Minuten")}
              </Button>
            ))}
          </div>
        </div>

        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-2.5">
          <div className="text-sm font-bold">{t("نام تیم‌ها (۲ تا ۴ تیم)", "Teamnamen (2 bis 4 Teams)")}</div>
          {teamInputs.map((val, idx) => (
            <input
              key={idx}
              type="text"
              disabled={!canControl}
              value={val}
              onChange={(e) => {
                const copy = [...teamInputs];
                copy[idx] = e.target.value;
                setTeamInputs(copy);
                if (idx < 2) teamNameEditedRef.current[idx] = true;
              }}
              placeholder={
                idx < 2
                  ? `${t("نام تیم", "Teamname")} ${idx + 1} (${t("الزامی", "erforderlich")})`
                  : `${t("نام تیم", "Teamname")} ${idx + 1} (${t("اختیاری", "optional")})`
              }
              className="w-full h-11 px-3 rounded-xl border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          ))}
        </div>

        {canControl ? (
          <Button
            size="lg"
            className="h-13 text-base font-bold rounded-2xl"
            disabled={validTeams.length < 2 || cmd.isPending}
            onClick={async () => {
              // شروع، تاریخچه و گل‌های این تایمر را پاک می‌کند — اول تایید،
              // و فقط وقتی configure واقعاً موفق شد به زمین مسابقه برو.
              if (
                !window.confirm(
                  t(
                    "با شروع مسابقات، تاریخچه و گل‌های این تایمر پاک می‌شود. ادامه می‌دهی؟",
                    "Mit dem Start werden Verlauf und Tore dieses Timers gelöscht. Wirklich fortfahren?",
                  ),
                )
              )
                return;
              triggerHapticFeedback();
              handleStopWhistle();
              setSharedSuccess(false);
              try {
                await cmd.mutateAsync({
                  kind: "op",
                  id: activeTimer.id,
                  op: { op: "configure", minutes: minutesInput, teams: validTeams },
                });
                setView("match");
              } catch {
                // cmd.error بالای فرم نشان داده می‌شود؛ در تنظیمات بمان.
              }
            }}
          >
            {t("شروع مسابقات", "Spiele starten")} ({validTeams.length} {t("تیم", "Teams")})
          </Button>
        ) : (
          <div className="text-center text-xs text-muted-foreground bg-muted/50 p-3 rounded-xl flex items-center justify-center gap-1.5">
            <Lock className="w-4 h-4" />
            {t("فقط مدیر تیم می‌تواند بازی را تنظیم و شروع کند.", "Nur der Teamadmin kann Spiele einstellen und starten.")}
          </div>
        )}

        {isConfigured && (
          <Button variant="ghost" size="sm" onClick={() => setView("match")}>
            {t("بازگشت به زمین مسابقه", "Zurück zum Spielfeld")} ←
          </Button>
        )}
      </div>
    );
  }

  // ============================================================
  // نما ۳: جدول نتایج و بهترین گلزنان
  // ============================================================
  if (effectiveView === "summary") {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-3 px-4">
        {renderTimerSwitcher()}
        {cmd.error && <p className="text-sm text-destructive" role="alert">{localizeError(cmd.error)}</p>}
        {renderCreateTimerForm()}

        <div className="text-center">
          <h1 className="text-xl font-extrabold">{t("جدول نتایج و گلزنان", "Ergebnisse und Torschützen")}</h1>
          {testMode && (
            <p className="mt-2 inline-block text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-full px-2.5 py-1">
              🧪 {t("حالت تست فعال است", "Testmodus aktiv")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {t("مجموع بازی‌های انجام شده:", "Gespielte Partien insgesamt:")} {state.history.length}
          </p>
        </div>

        {state.history.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 text-center">
              <Trophy className="w-6 h-6 text-amber-500 mx-auto mb-1" />
              <div className="text-[11px] text-muted-foreground">{t("بیشترین برد", "Meiste Siege")}</div>
              <div className="text-base font-black mt-0.5">{topWinsTeam?.team ?? "—"}</div>
              <div className="text-xs font-bold text-amber-600 mt-0.5">
                {topWinsTeam?.wins ?? "—"} {t("پیروزی", "Siege")}
              </div>
            </div>
            <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-3.5 text-center">
              <Flame className="w-6 h-6 text-orange-500 mx-auto mb-1" />
              <div className="text-[11px] text-muted-foreground">{t("بیشترین برد متوالی", "Längste Siegesserie")}</div>
              <div className="text-base font-black mt-0.5">{topStreakTeam?.team ?? "—"}</div>
              <div className="text-xs font-bold text-orange-600 mt-0.5">
                {topStreakTeam?.maxStreak ?? "—"} {t("برد پشت سر هم", "Siege in Folge")}
              </div>
            </div>
          </div>
        )}

        <div className="bg-card border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-sm text-right">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="p-2.5">{t("تیم", "Team")}</th>
                <th className="p-2.5 text-center">{t("برد", "Siege")}</th>
                <th className="p-2.5 text-center">{t("مساوی", "Unentschieden")}</th>
                <th className="p-2.5 text-center">{t("باخت", "Niederlagen")}</th>
                <th className="p-2.5 text-center">{t("متوالی", "Serie")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stats.map((row) => (
                <tr key={row.team}>
                  <td className="p-2.5 font-bold">{row.team}</td>
                  <td className="p-2.5 text-center font-black text-primary">{row.wins}</td>
                  <td className="p-2.5 text-center">{row.draws}</td>
                  <td className="p-2.5 text-center">{row.losses}</td>
                  <td className="p-2.5 text-center font-bold text-orange-500">{row.maxStreak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-card border rounded-2xl p-3.5 shadow-sm space-y-2">
          <div className="text-sm font-bold flex items-center gap-1.5">
            <GoalIcon className="w-4 h-4 text-emerald-600" />
            {t("بهترین گلزنان امروز", "Top-Torschützen heute")}
          </div>
          {scorers.length > 0 ? (
            <div className="divide-y">
              {scorers.map((sc, i) => {
                const player = teamData.members.find((m) => m.id === sc.userId);
                return (
                  <div key={sc.userId} className="py-2 flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {i + 1}. {player?.full_name ?? t("بازیکن", "Spieler")}
                    </span>
                    <span className="font-black text-emerald-600 bg-emerald-500/10 px-2.5 py-0.5 rounded-full text-xs">
                      {sc.goals} {t("گل", "Tore")} ⚽
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground text-center py-2">
              {t("هنوز گلی ثبت نشده است.", "Bisher wurden keine Tore erfasst.")}
            </div>
          )}
        </div>

        {canControl && state.history.length > 0 && (
          <Button
            size="lg"
            className="h-12 font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={action.isPending || sharedSuccess}
            onClick={handleShareToWall}
          >
            {sharedSuccess ? (
              <>
                <Check className="w-5 h-5" />
                {t("نتایج در رختکن تیم منتشر شد!", "Die Ergebnisse wurden in der Teamkabine geteilt!")}
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                {t("اشتراک‌گذاری نتایج در رختکن تیم", "Ergebnisse in der Teamkabine teilen")}
              </>
            )}
          </Button>
        )}
        {shareTestNotice && (
          <p className="text-xs font-bold text-center text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-xl px-3 py-2">
            {t(
              "در حالت تست نمی‌شود نتایج را در رختکن به اشتراک گذاشت — اول حالت تست را خاموش کن.",
              "Im Testmodus können keine Ergebnisse in der Teamkabine geteilt werden – schalte zuerst den Testmodus aus.",
            )}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <Button size="lg" variant="secondary" className="h-11 font-bold" onClick={() => setView("match")}>
            {t("بازگشت به زمین مسابقه", "Zurück zum Spielfeld")}
          </Button>
          {canControl && (
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 h-11 text-destructive hover:text-destructive gap-1.5"
                onClick={() => {
                  if (
                    !window.confirm(
                      t(
                        "روز جدید شروع شود؟ تاریخچه و گل‌های امروز پاک می‌شود.",
                        "Neuen Spieltag starten? Verlauf und Tore von heute werden gelöscht.",
                      ),
                    )
                  )
                    return;
                  runOp({ op: "newDay" });
                  setView("setup");
                }}
              >
                <RefreshCw className="w-4 h-4" />
                {t("شروع روز جدید", "Neuen Spieltag starten")}
              </Button>
              {timers.length > 1 && isAdmin && (
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 text-destructive"
                  title={t("حذف این تایمر", "Diesen Timer löschen")}
                  onClick={() => {
                    if (
                      !window.confirm(
                        t(
                          "این تایمر و همه گل‌ها و نتایج آن حذف شود؟ این کار برگشت ندارد.",
                          "Diesen Timer mit allen Toren und Ergebnissen löschen? Das kann nicht rückgängig gemacht werden.",
                        ),
                      )
                    )
                      return;
                    cmd.mutate({ kind: "delete", id: activeTimer.id });
                    setSelectedTimerId(null);
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================
  // نما ۲: زمین مسابقه زنده — صفحه اصلی
  // ترتیب از بالا به پایین: جدول امتیاز، حلقه، دکمه‌ها، گلزن، نتیجه.
  // ============================================================

  // یک خانه تیم در کارت گلزن: دکمه تیم (فقط تیم گل) + دکمه برنده.
  // تابع است، نه کامپوننت — پس با هر رندر دوباره ساخته نمی‌شود.
  const renderTeamCell = (team: string, idx: 0 | 1) => {
    const style = TEAM_STYLE[idx];
    const selected = (goalTeam || state.teamA) === team;
    const isWinner = winnerTeam === team;
    return (
      <div key={team} className="flex min-w-0 flex-col gap-1.5">
        <Button
          className={`min-h-14 h-auto w-full min-w-0 py-2.5 px-2 font-bold text-sm whitespace-normal flex-col gap-1 text-center ${
            selected ? `${style.button} text-white` : "bg-background hover:bg-muted"
          }`}
          variant={selected ? "default" : "outline"}
          title={team}
          onClick={() => {
            triggerHapticFeedback();
            setGoalTeam(team);
          }}
        >
          <span className="break-words whitespace-normal leading-snug w-full">{team}</span>
        </Button>
        <Button
          size="sm"
          variant={isWinner ? "default" : "outline"}
          className={`h-auto min-h-9 w-full min-w-0 py-1.5 px-1.5 font-bold gap-1 text-[11px] sm:text-xs whitespace-normal leading-tight text-center ${
            isWinner
              ? "bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-400"
              : "text-muted-foreground"
          }`}
          title={
            isWinner
              ? t("برنده انتخاب شده — برای لغو دوباره بزن", "Gewinner ausgewählt – erneut tippen zum Aufheben")
              : t("انتخاب این تیم به‌عنوان برنده", "Dieses Team als Gewinner wählen")
          }
          aria-pressed={isWinner}
          onClick={() => {
            triggerHapticFeedback();
            setWinnerTeam(isWinner ? "" : team);
          }}
        >
          {isWinner ? (
            <>🏆 {t("برنده", "Gewinner")}</>
          ) : (
            <>
              <Trophy className="w-3.5 h-3.5" />
              {t("انتخاب به‌عنوان برنده", "Als Gewinner wählen")}
            </>
          )}
        </Button>
      </div>
    );
  };

  return (
    <div className="max-w-md mx-auto flex flex-col items-center gap-3 py-2 sm:py-3 px-4 select-none">
      {isWhistling && (
        <div className="fixed inset-0 pointer-events-none z-50 animate-pulse bg-red-500/25" aria-hidden />
      )}
      {renderTimerSwitcher()}
      {testMode && (
        <div className="self-center bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 rounded-full px-2.5 py-1 text-[11px] font-bold text-center">
          🧪 {t("حالت تست فعال است", "Testmodus aktiv")}
        </div>
      )}
      {cmd.error && <p className="w-full text-sm text-destructive text-center" role="alert">{localizeError(cmd.error)}</p>}
      {renderCreateTimerForm()}

      {/* سربرگ: چرخ‌دنده | بازی فعلی | نشان زنده */}
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0"
            aria-expanded={showSettings}
            aria-label={t("تنظیمات", "Einstellungen")}
            title={t("تنظیمات", "Einstellungen")}
            onClick={() => setShowSettings((v) => !v)}
          >
            <Settings className="w-5 h-5" />
          </Button>
          {!canControl && (
            <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1 bg-emerald-500/10 px-2.5 py-1 rounded-full">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              {t("پخش زنده", "Live")}
            </span>
          )}
        </div>
        <span className="text-xs bg-primary/10 text-primary font-bold px-3 py-1 rounded-full">
          {currentMatchLabel} ({state.minutes} {t("دقیقه", "Minuten")})
        </span>
        <span className="w-9 shrink-0" aria-hidden="true" />
      </div>

      {/* پنل تنظیمات — بسته به‌صورت پیش‌فرض. همه کنترل‌های فرعی اینجاست:
          حالت تست، تنظیمات بازی، جدول، تست سوت، حذف جلسه (ادمین). */}
      {showSettings && (
        <div className="w-full bg-card border rounded-2xl p-3 space-y-2 shadow-sm">
          {canControl && (
            <Button
              variant={testMode ? "default" : "outline"}
              size="sm"
              className="w-full h-10 font-bold gap-1.5"
              disabled={cmd.isPending}
              onClick={() => runOp({ op: "testMode", on: !testMode })}
              title={t("در حالت تست، گل‌ها و نتایج در آمار واقعی حساب نمی‌شوند", "Im Testmodus zählen Tore und Ergebnisse nicht für die echten Statistiken")}
            >
              <FlaskConical className="w-4 h-4" />
              {t("حالت تست", "Testmodus")}
              <span className="text-[11px] font-bold opacity-80">{testMode ? t("فعال", "An") : t("خاموش", "Aus")}</span>
            </Button>
          )}
          {canControl && (
            <Button
              variant="outline"
              size="sm"
              className="w-full h-10 font-bold gap-1.5"
              onClick={() => {
                setMinutesInput(state.minutes);
                setTeamInputs([
                  state.teams[0] ?? "",
                  state.teams[1] ?? "",
                  state.teams[2] ?? "",
                  state.teams[3] ?? "",
                ]);
                teamNameEditedRef.current = [true, true];
                setShowSettings(false);
                setView("setup");
              }}
            >
              <Settings className="w-4 h-4" />
              {t("تنظیمات بازی", "Spieleinstellungen")}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="w-full h-10 font-bold gap-1.5"
            onClick={() => {
              setShowSettings(false);
              setView("summary");
            }}
          >
            <Trophy className="w-4 h-4 text-amber-500" />
            {t("جدول", "Tabelle")} ({state.history.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full h-10 font-bold gap-1.5"
            onClick={() => {
              unlockAudio();
              playWhistle(false);
            }}
          >
            <Volume2 className="w-4 h-4" />
            {t("تست سوت", "Pfeife testen")}
          </Button>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="w-full h-10 font-bold gap-1.5 text-destructive hover:text-destructive"
              disabled={cmd.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      "این تایمر و همه گل‌ها و نتایج آن کاملاً حذف شود؟ این کار برگشت ندارد.",
                      "Diese Timer-Sitzung mit allen Toren und Ergebnissen endgültig löschen? Das kann nicht rückgängig gemacht werden.",
                    ),
                  )
                ) {
                  cmd.mutate({ kind: "deleteSession", id: activeTimer.id });
                  setSelectedTimerId(null);
                }
              }}
            >
              <Trash2 className="w-4 h-4" />
              {t("حذف کامل این تایمر", "Timer-Sitzung löschen")}
            </Button>
          )}
        </div>
      )}

      {/* جدول امتیاز: دو ستون کاملاً مساوی، نشان VS در وسط.
          نام کوتاه («ع») و نام بلند روی یک خط پایه می‌نشینند و
          عددها همیشه تراز می‌مانند. «نوبت بعدی» ردیف جداست تا
          نام تیم بعدی هرگز بریده نشود. */}
      <div className="w-full bg-card border rounded-3xl px-4 py-5 sm:p-5 shadow-md text-center space-y-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {([state.teamA, state.teamB] as const).map((team, idx) => {
            const style = TEAM_STYLE[idx as 0 | 1];
            const goals = idx === 0 ? goalsA : goalsB;
            const cell = (
              <div key={team} className="min-w-0 flex flex-col items-center">
                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <span className={`w-2 h-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
                  {idx === 0 ? t("تیم اول", "Team 1") : t("تیم دوم", "Team 2")}
                </div>
                <div
                  className={`mt-1.5 min-h-[3.25rem] flex items-center justify-center font-black text-lg sm:text-xl break-words whitespace-normal leading-snug ${style.text}`}
                  title={team}
                >
                  {team}
                </div>
                <div className={`h-1.5 w-12 rounded-full ${style.bar}`} aria-hidden="true" />
                <div className={`mt-2.5 text-6xl font-black tabular-nums ${style.text} ${style.pill} rounded-2xl px-5 py-1`} dir="ltr">
                  {goals}
                </div>
              </div>
            );
            // نشان VS دقیقاً وسط دو ستون تیم می‌نشیند.
            return idx === 0 ? (
              <div key="scoreboard-row" className="contents">
                {cell}
                <div className="flex flex-col items-center justify-center px-1">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border bg-muted text-xs font-black text-muted-foreground">
                    VS
                  </span>
                </div>
              </div>
            ) : (
              cell
            );
          })}
        </div>
        {/* پیام چرخش بعد از ثبت نتیجه: برنده می‌ماند و بازی بعد با کیست. */}
        {nextGameFresh && lastGame && (
          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-full break-words whitespace-normal leading-snug">
            {lastGame.winner === DRAW
              ? t(`مساوی — ${state.teamA} با ${state.teamB} بازی می‌کنند`, `Unentschieden — ${state.teamA} gegen ${state.teamB}`)
              : t(
                  `🏆 ${lastGame.winner} می‌ماند — بازی بعد با ${lastGame.winner === state.teamA ? state.teamB : state.teamA}`,
                  `🏆 ${lastGame.winner} bleibt — als Nächstes gegen ${lastGame.winner === state.teamA ? state.teamB : state.teamA}`,
                )}
          </div>
        )}
        {/* صف انتظار: ترتیب کامل — تیم اول همان «نوبت بعدی» است. */}
        {state.queue.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground font-bold">{t("صف انتظار:", "Warteschlange:")}</span>
            {state.queue.map((q, i) => (
              <span
                key={`${q}-${i}`}
                className={`px-2 py-1 rounded-full font-bold break-words whitespace-normal leading-snug ${
                  i === 0
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {i + 1}. {q}
                {i === 0 ? ` · ${t("بعدی", "Als Nächstes")}` : ""}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* حلقه تایمر: روی موبایل کوچک‌تر تا کامل دیده شود؛ در ۰۰:۰۰ قرمز. */}
      <div
        className={`w-44 h-44 sm:w-56 sm:h-56 shrink-0 rounded-full border-8 flex flex-col items-center justify-center shadow-md transition-colors ${
          remMs === 0
            ? "border-destructive bg-destructive/10 text-destructive animate-pulse"
            : isRunning
            ? "border-primary bg-primary/5 text-foreground"
            : "border-muted bg-card text-foreground"
        }`}
      >
        <span className="text-5xl sm:text-6xl font-black tracking-wider" dir="ltr">
          {formattedTime}
        </span>
        <span className="font-mono text-lg font-bold tabular-nums text-muted-foreground" dir="ltr">
          .{String(centis).padStart(2, "0")}
        </span>
        <span className="text-xs text-muted-foreground mt-2">
          {remMs === 0 ? t("سوت پایان!", "Abpfiff!") : isRunning ? t("در حال بازی...", "Spiel läuft...") : t("آماده شروع", "Bereit zum Start")}
        </span>
      </div>

      {isWhistling && (
        <Button
          size="lg"
          variant="destructive"
          className="w-full h-12 text-base font-black gap-2 animate-bounce"
          onClick={handleStopWhistle}
        >
          <Volume2 className="w-5 h-5" />
          {t("قطع صدای سوت", "Pfeife ausschalten")}
        </Button>
      )}

      {canControl ? (
        <>
          {/* ردیف کنترل: شروع + ریست + بازگشت + صدا — هر چهار در یک
              ردیف، هم‌قد. دکمه شروع min-w-0 دارد و جمع می‌شود؛ سه دکمه
              آیکون مربع ۵۶ پیکسلی ثابت‌اند؛ بازگشت همیشه رندر می‌شود
              (خالی = غیرفعال) تا صدا هرگز جابه‌جا نشود. */}
          <div className="flex items-stretch gap-2 w-full min-w-0">
            <Button
              size="lg"
              className="flex-1 min-w-0 h-14 text-lg font-bold gap-2"
              variant={isRunning ? "secondary" : "default"}
              disabled={cmd.isPending}
              onClick={() => {
                triggerHapticFeedback();
                unlockAudio();
                if (remMs === 0 && !isRunning) {
                  // یک ضربه در ۰۰:۰۰: ریست به مدت کامل + شروع فوری.
                  // گل‌های بازی قبل و انتخاب برنده نباید بمانند
                  // (سرور هم روی restart گل‌ها را پاک می‌کند).
                  warmUpTorch();
                  setGuestGoals({});
                  setWinnerTeam("");
                  runOp({ op: "restart" });
                  return;
                }
                if (!isRunning) warmUpTorch();
                runOp({ op: isRunning ? "pause" : "start" });
              }}
            >
              {isRunning ? <Pause className="w-5 h-5 shrink-0" /> : <Play className="w-5 h-5 shrink-0" />}
              <span className="truncate">
                {isRunning ? t("توقف", "Pause") : remMs === 0 ? t("شروع دوباره", "Neu starten") : t("شروع", "Start")}
              </span>
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-14 w-14 shrink-0 px-0"
              disabled={cmd.isPending}
              onClick={() => {
                const full = state.minutes * 60_000;
                const started = state.running || remMs < full;
                if (started && !window.confirm(t("زمان بازی ریست شود؟", "Spielzeit wirklich zurücksetzen?"))) return;
                runOp({ op: "resetClock" });
              }}
              title={t("ریست زمان", "Zeit zurücksetzen")}
            >
              <RotateCcw className="w-5 h-5" />
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-14 w-14 shrink-0 px-0 text-amber-600 border-amber-500/40"
              disabled={cmd.isPending || state.undo.length === 0}
              onClick={() => runOp({ op: "undo" })}
              title={t("بازگشت (Undo)", "Letzte Aktion rückgängig")}
            >
              <Undo2 className="w-5 h-5 shrink-0" />
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-14 w-14 shrink-0 px-0"
              onClick={() => {
                unlockAudio();
                playWhistle(false);
              }}
              title={t("تست سوت", "Pfeife testen")}
            >
              <Volume2 className="w-5 h-5 shrink-0" />
            </Button>
          </div>

          {/* کارت گلزن */}
          <div className="w-full bg-card border rounded-2xl p-3 space-y-2 shadow-sm">
            <div className="text-xs font-bold text-muted-foreground flex items-center gap-1">
              <GoalIcon className="w-3.5 h-3.5 text-emerald-600" />
              {t("ثبت گل (اضافه شدن به جدول گلزنان):", "Tor erfassen (wird zur Torschützenliste hinzugefügt):")}
            </div>

            {/* تیم الف — مساوی — تیم ب، در یک ردیف و داخل کادر.
                هر خانه min-w-0 دارد و دکمه‌ها می‌شکنند، پس ردیف هرگز
                از کادر بیرون نمی‌زند. items-start یعنی دکمه مساوی فقط
                هم‌قد دکمه تیم است، نه کشیده تا پایین. ضربه روی تیم فقط
                تیم گل را انتخاب می‌کند؛ برنده با دکمه زیر آن است و فقط
                تیم انتخاب‌شده نشان 🏆 دارد. */}
            <div className="grid min-w-0 w-full grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-2 items-start">
              {renderTeamCell(state.teamA, 0)}
              <Button
                variant={winnerTeam === DRAW ? "default" : "outline"}
                disabled={cmd.isPending}
                className="min-h-14 h-auto min-w-0 px-2 font-bold whitespace-normal text-center text-[11px] leading-tight"
                title={t("مساوی", "Unentschieden")}
                onClick={() => {
                  triggerHapticFeedback();
                  setWinnerTeam(winnerTeam === DRAW ? "" : DRAW);
                }}
              >
                {t("مساوی", "Unentschieden")}
              </Button>
              {renderTeamCell(state.teamB, 1)}
            </div>

            {presentIds.size > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {t("اول بازیکن‌های حاضر امروز، بعد بقیه اعضا.", "Zuerst die heute anwesenden Spieler, dann die übrigen Mitglieder.")}
              </p>
            )}

            {recentScorerIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground">
                  {t("گلزنان اخیر:", "Letzte Torschützen:")}
                </span>
                {recentScorerIds.map((id) => {
                  const m = approvedMembers.find((member) => member.id === id);
                  if (!m) return null;
                  return (
                    <Button
                      key={id}
                      size="sm"
                      variant="outline"
                      className={`h-9 px-2.5 rounded-full text-xs font-bold ${
                        goalPlayerId === id ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600" : ""
                      }`}
                      onClick={() => {
                        triggerHapticFeedback();
                        setGoalPlayerId(id);
                      }}
                    >
                      {m.full_name}
                    </Button>
                  );
                })}
              </div>
            )}

            {approvedMembers.length > 8 && (
              <input
                value={goalSearch}
                onChange={(e) => setGoalSearch(e.target.value)}
                placeholder={t("جستجوی بازیکن...", "Spieler suchen...")}
                aria-label={t("جستجوی بازیکن", "Spieler suchen")}
                className="w-full h-10 px-3 rounded-xl border bg-background text-sm"
              />
            )}

            <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto">
              {filteredMembers.map((m) => {
                const selected = goalPlayerId === m.id;
                return (
                  <Button
                    key={m.id}
                    variant="outline"
                    title={scorerLabel(m)}
                    className={`min-h-14 h-auto py-2 px-2.5 justify-start gap-2 text-sm font-bold ${
                      selected ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 ring-2 ring-emerald-700" : ""
                    }`}
                    onClick={() => {
                      triggerHapticFeedback();
                      setGoalPlayerId(m.id);
                    }}
                  >
                    <span
                      className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-extrabold ${
                        selected ? "bg-white/25 text-white" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {m.full_name.charAt(0)}
                    </span>
                    <span
                      className="text-xs leading-snug break-words whitespace-normal text-start flex-1 min-w-0 line-clamp-2"
                      title={scorerLabel(m)}
                    >
                      {scorerLabel(m)}
                    </span>
                  </Button>
                );
              })}
              {guestList.map((g) => {
                const selected = goalPlayerId === g.id;
                return (
                  <Button
                    key={g.id}
                    variant="outline"
                    className={`min-h-14 h-auto py-2 px-2.5 justify-start gap-2 text-sm font-bold ${
                      selected
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 ring-2 ring-emerald-700"
                        : "border-dashed"
                    }`}
                    onClick={() => {
                      triggerHapticFeedback();
                      setGoalPlayerId(g.id);
                    }}
                  >
                    <span
                      className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-extrabold ${
                        selected ? "bg-white/25 text-white" : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {g.name.charAt(0)}
                    </span>
                    <span className="text-xs leading-snug break-words whitespace-normal text-start flex-1 min-w-0">
                      {g.name} · {t("مهمان", "Gast")}
                      {(guestGoals[g.id]?.count ?? 0) > 0 ? ` · ${guestGoals[g.id]!.count} ⚽` : ""}
                    </span>
                  </Button>
                );
              })}
              {!filteredMembers.length && !guestList.length && (
                <p className="col-span-2 text-xs text-muted-foreground text-center py-2">
                  {t("بازیکنی پیدا نشد.", "Kein Spieler gefunden.")}
                </p>
              )}
            </div>

            <div className="flex gap-1.5">
              <input
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && guestName.trim()) addGuest();
                }}
                placeholder={t("+ افزودن نام جدید", "+ Gast hinzufügen")}
                aria-label={t("افزودن نام جدید", "Neuen Namen hinzufügen")}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl border bg-background text-sm"
              />
              <Button size="sm" variant="outline" className="h-10 shrink-0 gap-1" disabled={!guestName.trim()} onClick={addGuest}>
                <UserPlus className="w-4 h-4" />
                {t("افزودن", "Hinzufügen")}
              </Button>
            </div>

            <div className="flex gap-1.5">
              <Button
                size="sm"
                className="h-12 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-100 disabled:bg-emerald-600/40 disabled:text-white/90"
                disabled={!goalPlayerId || cmd.isPending || scoring}
                onClick={() => {
                  if (!goalPlayerId || scoring) return;
                  triggerHapticFeedback();
                  // مهمان فقط محلی است: گل روی همین گوشی شمرده می‌شود و
                  // هرگز به سرور نمی‌رود (UUID واقعی ندارد).
                  if (goalPlayerId.startsWith("guest-")) {
                    const team = goalTeam || state.teamA;
                    setGuestGoals((prev) => ({
                      ...prev,
                      [goalPlayerId]: { team, count: (prev[goalPlayerId]?.count ?? 0) + 1 },
                    }));
                    setScoring(true);
                    window.setTimeout(() => setScoring(false), 500);
                    return;
                  }
                  setScoring(true);
                  runOp({ op: "goal", goal: { userId: goalPlayerId, team: goalTeam || state.teamA } });
                  // بازیکن انتخاب‌شده می‌ماند تا گل دوم یک ضربه باشد.
                }}
              >
                +1 {t("گل", "Tor")}
              </Button>
              {goalPlayerId && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-12 px-3 shrink-0"
                  title={t("پاک کردن انتخاب", "Auswahl löschen")}
                  aria-label={t("پاک کردن انتخاب", "Auswahl löschen")}
                  onClick={() => setGoalPlayerId("")}
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>

          {/* کارت نتیجه — فقط بعد از ۰۰:۰۰ فعال است (سرور هم همین را
              اجبار می‌کند). */}
          <div className="w-full bg-muted/40 border rounded-2xl p-3 space-y-2">
            <div className="text-xs font-bold text-center text-muted-foreground flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t("ثبت نتیجه", "Ergebnis erfassen")} {currentMatchLabel}
            </div>
            {remMs === 0 && (
              <p className="text-[11px] text-muted-foreground text-center">
                {winnerTeam === DRAW
                  ? t("مساوی انتخاب شده است.", "Unentschieden ausgewählt.")
                  : winnerName
                    ? `${t("برنده:", "Gewinner:")} ${winnerName}`
                    : goalsA > goalsB
                      ? `${t("پیشتاز:", "Führend:")} ${state.teamA}`
                      : goalsB > goalsA
                        ? `${t("پیشتاز:", "Führend:")} ${state.teamB}`
                        : t("هنوز برنده‌ای انتخاب نشده — برای ثبت مساوی، دکمه مساوی کنار نام تیم‌ها را بزن.", "Noch kein Gewinner gewählt – für ein Unentschieden den Unentschieden-Knopf neben den Teamnamen drücken.")}
              </p>
            )}
            {/* شیر یا خط، بازی اول مساوی (فقط ۳ تیم): مدیر با سکه تعیین
                می‌کند کدام تیم در زمین بماند. */}
            {remMs === 0 && firstGameDraw && (
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 text-center">
                  🪙 {t("بازی اول مساوی شد — شیر یا خط بیندازید؛ مدیر تعیین می‌کند کدام تیم در زمین بماند.", "Erstes Spiel unentschieden – Münze werfen; der Admin bestimmt, welches Team bleibt.")}
                </p>
                <div className="flex gap-2">
                  {[state.teamA, state.teamB].map((team) => (
                    <Button
                      key={team}
                      type="button"
                      size="sm"
                      variant={coinTossStay === team ? "default" : "outline"}
                      className="flex-1 min-w-0"
                      onClick={() => setCoinTossStay(coinTossStay === team ? "" : team)}
                    >
                      <span className="truncate">{team} {t("می‌ماند", "bleibt")}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <Button
              size="lg"
              className="h-12 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              disabled={cmd.isPending || remMs > 0 || needsCoinToss}
              title={
                needsCoinToss
                  ? t("اول با شیر یا خط تعیین کن کدام تیم بماند.", "Bestimme zuerst per Münzwurf, welches Team bleibt.")
                  : remMs > 0
                    ? t("نتیجه فقط بعد از سوت پایان (۰۰:۰۰) ثبت می‌شود.", "Das Ergebnis kann erst nach dem Abpfiff (00:00) gespeichert werden.")
                    : undefined
              }
              onClick={() => {
                const winner = winnerTeam || (goalsA > goalsB ? state.teamA : goalsB > goalsA ? state.teamB : DRAW);
                runOp({
                  op: "result",
                  winner,
                  ...(firstGameDraw && coinTossStay ? { stays: coinTossStay } : {}),
                });
              }}
            >
              {t("ثبت نتیجه و چرخش تیم‌ها", "Ergebnis speichern & rotieren")}
            </Button>
          </div>

          {/* قوانین بازی — ۳ تیم و ۴ تیم، همان‌طور که تایید شده است. */}
          <details className="w-full bg-card border rounded-2xl p-3 shadow-sm">
            <summary className="text-sm font-bold cursor-pointer select-none">
              📖 {t("قوانین بازی", "Spielregeln")}
            </summary>
            <div className="mt-2 space-y-2 text-xs text-muted-foreground leading-relaxed">
              <p className="font-bold text-foreground">{t("۳ تیم:", "3 Teams:")}</p>
              <ol className="space-y-1 list-decimal ps-4">
                <li>{t("دو تیم بازی می‌کنند، تیم سوم منتظر است.", "Zwei Teams spielen, das dritte wartet.")}</li>
                <li>{t("برنده در زمین می‌ماند.", "Der Gewinner bleibt auf dem Feld.")}</li>
                <li>{t("بازنده بیرون می‌رود و به آخر صف انتظار می‌رود.", "Der Verlierer geht raus und ans Ende der Warteschlange.")}</li>
                <li>{t("تیم منتظر با برنده بازی می‌کند.", "Das wartende Team spielt gegen den Gewinner.")}</li>
                <li>{t("مساوی — با گل یا بدون گل: تیم تازه‌وارد در میدان می‌ماند، تیم دیگر بیرون می‌رود و تیم منتظر با تیم مانده بازی می‌کند.", "Unentschieden – mit oder ohne Tor: Das zuletzt reingekommene Team bleibt auf dem Feld, das andere geht raus, und das wartende Team spielt gegen das bleibende Team.")}</li>
                <li>{t("تیم جدید که وارد زمین می‌شود، توپ را دارد.", "Das neu reinkommende Team hat den Ball.")}</li>
                <li>{t("هر بازی ۷ دقیقه است.", "Jedes Spiel dauert 7 Minuten.")}</li>
                <li>{t("برد ۳ امتیاز، مساوی ۱ امتیاز.", "Sieg 3 Punkte, Unentschieden 1 Punkt.")}</li>
                <li>{t("بازی اول مساوی شد: شیر یا خط می‌اندازند و مدیر تعیین می‌کند کدام تیم بماند.", "Erstes Spiel unentschieden: Münze werfen, der Admin bestimmt, welches Team bleibt.")}</li>
              </ol>
              <p className="font-bold text-foreground">{t("۴ تیم:", "4 Teams:")}</p>
              <ol className="space-y-1 list-decimal ps-4">
                <li>{t("دو تیم بازی می‌کنند، دو تیم منتظرند.", "Zwei Teams spielen, zwei warten.")}</li>
                <li>{t("برنده در زمین می‌ماند.", "Der Gewinner bleibt auf dem Feld.")}</li>
                <li>{t("بازنده بیرون می‌رود و به آخر صف انتظار می‌رود.", "Der Verlierer geht raus und ans Ende der Warteschlange.")}</li>
                <li>{t("تیمی که بیشتر منتظر بوده، با برنده بازی می‌کند.", "Das Team, das am längsten gewartet hat, spielt gegen den Gewinner.")}</li>
                <li>{t("مساوی: هر دو تیم بیرون می‌روند، دو تیم منتظر بازی می‌کنند.", "Unentschieden: Beide Teams gehen raus, die zwei wartenden Teams spielen.")}</li>
                <li>{t("اگر دو تیم به یک اندازه منتظر بودند، مدیر تعیین می‌کند کدام تیم بیاید.", "Wenn zwei Teams gleich lang gewartet haben, bestimmt der Admin, welches Team reinkommt.")}</li>
                <li>{t("تیم جدید که وارد زمین می‌شود، توپ را دارد.", "Das neu reinkommende Team hat den Ball.")}</li>
                <li>{t("هر بازی ۷ دقیقه است.", "Jedes Spiel dauert 7 Minuten.")}</li>
                <li>{t("برد ۳ امتیاز، مساوی ۱ امتیاز.", "Sieg 3 Punkte, Unentschieden 1 Punkt.")}</li>
              </ol>
            </div>
          </details>
        </>
      ) : (
        <div className="w-full text-center text-xs text-muted-foreground bg-muted/40 border rounded-xl p-3 flex items-center justify-center gap-1.5">
          <Lock className="w-3.5 h-3.5" />
          {t("زمان و نتایج به صورت زنده با گوشی مدیر تیم هماهنگ است.", "Zeit und Ergebnisse werden live mit dem Gerät des Teamadmins synchronisiert.")}
        </div>
      )}

      {(scorers.length > 0 || Object.values(guestGoals).some((g) => g.count > 0)) && (
        <div className="w-full bg-card border rounded-2xl p-3 space-y-1.5">
          <div className="text-xs font-bold text-muted-foreground">⚽ {t("گلزنان برتر امروز", "Top-Torschützen heute")}</div>
          <div className="flex flex-wrap gap-1.5">
            {scorers.slice(0, 5).map((sc) => {
              const name = teamData.members.find((m) => m.id === sc.userId)?.full_name ?? t("بازیکن", "Spieler");
              return (
                <span key={sc.userId} className="text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold px-2.5 py-1 rounded-full">
                  {name}: {sc.goals}
                </span>
              );
            })}
            {guests
              .filter((g) => (guestGoals[g.id]?.count ?? 0) > 0)
              .map((g) => (
                <span key={g.id} className="text-xs bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold px-2.5 py-1 rounded-full">
                  {g.name}: {guestGoals[g.id]!.count} · {t("مهمان", "Gast")} · {t("فقط همین گوشی", "Nur auf diesem Gerät")}
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
