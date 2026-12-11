// ============================================================
// تایمر زنده — Push 18: بخش گلزن کاملاً حذف شد؛ نتیجه فقط برد/مساوی
// است، بعد از ثبت نتیجه تایمر خودش ریست می‌شود و بازی بعد پیشنهاد
// می‌شود. مرحلهٔ ۲: گل‌شمار مشترک اختیاری (پیش‌فرض خاموش) با
// توقف خودکار در ۲ گل. مرحلهٔ ۳: ظاهر ظریف روشن — حلقهٔ پیشرفت
// سبز/نارنجی/قرمز، دکمه‌های ‎+1‎/‎+2‎ دقیقه سمت راست حلقه، نوار
// اعلام برنده/مساوی وسط بازی ساعت را روی سرور متوقف می‌کند و
// انتخاب بین همهٔ مدیرها مشترک است؛ Play بازی را ادامه می‌دهد.
// برگردان و تیم بعدی، سوت پایان در ۲ گل. آیکون‌ها باید با شکل‌شان
// فهمیده شوند؛ متن کم است و ردیف آیکون‌ها هرگز به‌هم نمی‌ریزد.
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
  Undo2,
  Trash2,
  Lock,
  Radio,
  FlaskConical,
  Scale,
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
  timerRing,
  totalDurationMs,
  MAX_EXTRA_MS,
  type TimerOp,
} from "@/lib/team/timer";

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
    button: "bg-emerald-600 hover:bg-emerald-700",
  },
  {
    dot: "bg-red-500",
    bar: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    button: "bg-red-600 hover:bg-red-700",
  },
] as const;

type View = "auto" | "setup" | "summary" | "match";

// ============================================================
// کامپوننت اصلی
// ============================================================
function TimerPage() {
  const qc = useQueryClient();
  const action = useAction();
  const lang = useLang();
  const t = useT();
  const { data: teamData } = useSuspenseQuery(teamOptions);

  // --- داده زنده: SSE مسیر اصلی است؛ نظرسنجی پشتیبان است و حتی
  // هنگام اجرای بازی هم هر ۲.۵ ثانیه چک می‌شود تا گل، وقت اضافه
  // یا توقف توسط مدیر دیگر روی همه گوشی‌ها دیده شود، حتی اگر
  // SSE قطع شده باشد. شمارش معکوس سمت کاربر از endsAt حساب می‌شود.
  const timersQuery = useQuery({
    queryKey: ["live-timers"],
    queryFn: () => getTimers(),
    refetchInterval: (query) =>
      (query.state.data?.timers ?? []).some((x) => x.state?.running) ? 2500 : 3000,
    refetchOnWindowFocus: true,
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
  // برنده با سه دکمه آیکون‌دار در کارت نتیجه اعلام می‌شود و انتخاب
  // در وضعیت مشترک سرور است (state.selectedWinner)، نه محلی: اعلام
  // برنده/مساوی ساعت را روی همهٔ گوشی‌ها متوقف می‌کند.
  // شیر یا خط، بازی اول مساوی (فقط ۳ تیم): مدیر با سکه تعیین می‌کند
  // کدام تیم در زمین بماند ("" = هنوز انتخاب نشده).
  const [coinTossStay, setCoinTossStay] = useState("");
  const [sharedSuccess, setSharedSuccess] = useState(false);
  const [shareTestNotice, setShareTestNotice] = useState(false);
  // نام تایپی کاربر مال خودش است: عوض‌کردن زبان هرگز آن را بازنویسی
  // نمی‌کند — فقط پیش‌فرض‌های دست‌نخورده ترجمه می‌شوند.
  const teamNameEditedRef = useRef([false, false]);
  // Double-tap guard for goal buttons: one tap = one goal, even if
  // the finger bounces before the mutation disables the buttons.
  const scoreTapRef = useRef(0);
  // Double-tap guard for +1/+2 extra-time pills, same idea.
  const addTimeTapRef = useRef(0);
  // 2-goal whistle fires once on the transition into a 2-goal finish.
  // null = first sight of this timer (joining late must not whistle).
  const prevTwoGoalRef = useRef<{ id: string | null; value: boolean } | null>(null);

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

  // سوت پایان در ۲ گل — مثل سوت ۰۰:۰۰، ولی فقط یک بار در لحظهٔ
  // رسیدن به ۲ گل. گوشی‌ای که دیر وارد صفحه شود سوت نمی‌شنود، و
  // اصلاح گل به زیر ۲ سوت را قطع می‌کند.
  const twoGoalNow =
    !!state?.goalCounter && ((state.scoreA ?? 0) >= 2 || (state.scoreB ?? 0) >= 2);
  useEffect(() => {
    const prev = prevTwoGoalRef.current;
    prevTwoGoalRef.current = { id: activeTimer?.id ?? null, value: twoGoalNow };
    // First sight of a timer (or switching to another one) never whistles.
    if (!prev || prev.id !== (activeTimer?.id ?? null) || prev.value === twoGoalNow) return;
    if (twoGoalNow) {
      setIsWhistling(true);
      if (activeAudioCtx && activeAudioCtx.state === "suspended") {
        void activeAudioCtx.resume().catch(() => {});
      }
      playWhistle(true);
      startTimerEndAlert();
    } else {
      stopWhistle();
      stopTimerEndAlert();
      setIsWhistling(false);
    }
  }, [twoGoalNow, activeTimer?.id]);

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


  // با ثبت نتیجه یا عوض‌کردن تایمر، انتخاب شیر یا خط بازی قبل
  // نباید به بازی بعد سرایت کند. (انتخاب برنده در سرور است و با
  // ثبت نتیجه خودش پاک می‌شود.)
  const historyLength = state?.history.length ?? 0;
  const activeTimerId = activeTimer?.id ?? null;
  useEffect(() => {
    setCoinTossStay("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLength, activeTimerId]);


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

  const runScore = (side: "A" | "B", delta: 1 | -1) => {
    const nowTap = Date.now();
    if (nowTap - scoreTapRef.current < 600) return;
    scoreTapRef.current = nowTap;
    runOp({ op: "score", side, delta });
  };

  const runAddTime = (minutes: 1 | 2) => {
    const nowTap = Date.now();
    if (nowTap - addTimeTapRef.current < 600) return;
    addTimeTapRef.current = nowTap;
    runOp({ op: "addTime", minutes });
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
  const testMode = !!state.testMode;
  const topWinsTeam = stats[0];
  const topStreakTeam = [...stats].sort((a, b) => b.maxStreak - a.maxStreak)[0];
  // گل‌شمار مشترک (مرحلهٔ ۲): کلید و عدد گل‌ها در وضعیت سرور است و
  // روی گوشی همه یکسان دیده می‌شود. خاموش = صفحه خلوت مثل قبل.
  const goalCounter = !!state.goalCounter;
  const scoreA = state.scoreA ?? 0;
  const scoreB = state.scoreB ?? 0;
  const twoGoalTeam = goalCounter
    ? scoreA >= 2
      ? state.teamA
      : scoreB >= 2
        ? state.teamB
        : ""
    : "";
  // نتیجه‌ای که عدد گل‌ها نشان می‌دهد: برندهٔ ۲ گله وسط بازی، یا در
  // ۰۰:۰۰ برنده/مساوی بر اساس عدد. مدیر در ۰۰:۰۰ می‌تواند انتخاب را
  // عوض کند؛ در ۲ گل انتخاب قفل است (سرور هم همین را اجبار می‌کند).
  const scoreWinner = !goalCounter
    ? ""
    : twoGoalTeam
      ? twoGoalTeam
      : remMs === 0
        ? scoreA > scoreB
          ? state.teamA
          : scoreB > scoreA
            ? state.teamB
            : DRAW
        : "";
  const effectiveWinner = twoGoalTeam || state.selectedWinner || scoreWinner;
  const winnerName = effectiveWinner === DRAW ? null : effectiveWinner || null;
  // شیر یا خط، بازی اول مساوی (فقط ۳ تیم): تا مدیر با سکه تعیین نکند
  // کدام تیم بماند، نتیجه ثبت نمی‌شود.
  const firstGameDraw =
    historyLength === 0 && state.teams.length === 3 && effectiveWinner === DRAW;
  const needsCoinToss = firstGameDraw && !coinTossStay;
  // ثبت زودهنگام (گل‌شمار خاموش): بازی شروع شده ولی زمان هنوز تمام
  // نشده — مثلاً یک تیم وسط بازی به ۲ گل رسیده است. مدیر با یک
  // تأییدیه می‌تواند برنده/مساوی را همین حالا ثبت کند. بازیِ شروع‌نشده
  // (زمان کامل و تایمر خاموش) هرگز قابل ثبت نیست. با گل‌شمار روشن،
  // ثبت وسط بازی فقط در ۲ گل و بدون تأییدیه است.
  const totalMs = totalDurationMs(state);
  const extraMs = state.extraMs ?? 0;
  const ring = timerRing(remMs, totalMs, !!twoGoalTeam);
  const gameStarted = !!state.running || remMs < totalMs || scoreA + scoreB > 0;
  const isEarlyResult = remMs > 0;
  const canSubmitResult = goalCounter
    ? remMs === 0 || !!twoGoalTeam
    : remMs === 0 || gameStarted;

  // پیام بعد از ثبت نتیجه: برنده می‌ماند و با چه کسی بازی بعد را دارد.
  // فقط وقتی بازی بعدی هنوز شروع نشده نشان داده می‌شود.
  const lastGame = state.history[state.history.length - 1] ?? null;
  // بازی بعد آماده است وقتی تایمر نمی‌دود و زمان کامل است — یعنی
  // درست بعد از ثبت نتیجه (سرور خودش تایمر را ریست می‌کند).
  const nextGameReady = !isRunning && extraMs === 0 && remMs >= state.minutes * 60_000;
  // تیم بعدی از صف انتظار می‌آید؛ توپ با تیم تازه‌وارد است — یعنی
  // تیمی که دیرتر وارد زمین شده (`longer` تیم اولِ واردشده است).
  const nextTeam = state.queue[0] ?? null;
  const ballTeam =
    state.history.length > 0
      ? state.longer === state.teamA
        ? state.teamB
        : state.teamA
      : null;
  const canAddTime =
    canControl && gameStarted && remMs > 0 && !twoGoalTeam && extraMs < MAX_EXTRA_MS;

  // آخرین اقدام و نام مدیر (مرحلهٔ ۴): سرور اسم را از نشست کاربر
  // می‌زند، نه از گوشی؛ روی گوشی همه زنده یکسان دیده می‌شود.
  const lastAction = state.lastAction ?? null;
  const lastActionLabel = (() => {
    if (!lastAction) return "";
    const clock = `${String(Math.floor(lastAction.clockMs / 60_000)).padStart(2, "0")}:${String(Math.floor((lastAction.clockMs % 60_000) / 1000)).padStart(2, "0")}`;
    const what =
      lastAction.kind === "score"
        ? lastAction.delta === -1
          ? `${t("کم کردن گل", "Tor korrigiert")} ${lastAction.team ?? ""}`
          : `${t("گل", "Tor")} ${lastAction.team ?? ""}`
        : lastAction.kind === "addTime"
          ? `${t("وقت اضافه", "Extrazeit")} +${lastAction.minutes ?? ""} ${t("دقیقه", "Min.")}`
          : lastAction.kind === "selectWinner"
            ? !lastAction.team
              ? t("انتخاب نتیجه برداشته شد", "Ergebnis-Auswahl aufgehoben")
              : lastAction.team === DRAW
                ? t("مساوی اعلام شد", "Unentschieden erklärt")
                : `${t("برنده اعلام شد:", "Sieger erklärt:")} ${lastAction.team}`
            : lastAction.kind === "result"
              ? lastAction.team === DRAW
                ? t("ثبت مساوی", "Unentschieden gespeichert")
                : `${t("ثبت نتیجه — برنده", "Ergebnis gespeichert — Gewinner")} ${lastAction.team ?? ""}`
            : lastAction.kind === "start"
              ? t("شروع بازی", "Spiel gestartet")
              : lastAction.kind === "pause"
                ? t("توقف بازی", "Spiel pausiert")
                : lastAction.kind === "undo"
                  ? t("برگرداندن اقدام قبلی", "Letzte Aktion rückgängig")
                  : lastAction.kind === "goalCounter"
                    ? `${t("گل‌شمار", "Torzähler")} ${lastAction.on ? t("روشن", "an") : t("خاموش", "aus")}`
                    : lastAction.kind === "testMode"
                      ? `${t("حالت تست", "Testmodus")} ${lastAction.on ? t("روشن", "an") : t("خاموش", "aus")}`
                      : lastAction.kind === "resetClock"
                        ? t("ریست زمان", "Zeit zurückgesetzt")
                        : lastAction.kind === "restart"
                          ? t("شروع دوباره", "Neu gestartet")
                          : lastAction.kind === "goal"
                            ? `${t("ثبت گلزن", "Torschütze")} ${lastAction.team ?? ""}`
                            : lastAction.kind === "newDay"
                              ? t("شروع روز جدید", "Neuer Spieltag")
                              : t("شروع مسابقات", "Spiele eingerichtet");
    return `${t("آخرین اقدام:", "Letzte Aktion:")} ${lastAction.actorName} · ${what} · ${clock}`;
  })();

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
                    "با شروع مسابقات، تاریخچه این تایمر پاک می‌شود. ادامه می‌دهی؟",
                    "Mit dem Start wird der Verlauf dieses Timers gelöscht. Wirklich fortfahren?",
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
          <h1 className="text-xl font-extrabold">{t("جدول نتایج", "Ergebnisse")}</h1>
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


        {state.history.length > 0 && (
          <div className="bg-card border rounded-2xl p-3.5 shadow-sm">
            <div className="text-xs font-bold text-muted-foreground mb-2">
              {t("تاریخچه بازی‌ها", "Spielverlauf")}
            </div>
            <ul className="divide-y text-sm">
              {[...state.history].reverse().map((g) => (
                <li key={g.n} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold break-words">
                      {t("بازی", "Spiel")} {g.n}: {g.teamA}
                      {g.scoreA !== undefined && g.scoreB !== undefined
                        ? ` ${g.scoreA}–${g.scoreB} `
                        : " – "}
                      {g.teamB}
                    </span>
                    <span className="shrink-0 text-xs font-bold text-muted-foreground">
                      {g.winner === DRAW
                        ? t("مساوی", "Unentschieden")
                        : `${t("برنده:", "Gewinner:")} ${g.winner}`}
                    </span>
                  </div>
                  {g.recordedBy?.name && (
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {t("ثبت‌شده توسط:", "Gespeichert von:")} {g.recordedBy.name}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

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
                        "روز جدید شروع شود؟ تاریخچه امروز پاک می‌شود.",
                        "Neuen Spieltag starten? Der Verlauf von heute wird gelöscht.",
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
                          "این تایمر و همه نتایج آن حذف شود؟ این کار برگشت ندارد.",
                          "Diesen Timer mit allen Ergebnissen löschen? Das kann nicht rückgängig gemacht werden.",
                        ),
                      )
                    )
                      return;
                    cmd.mutate({ kind: "deleteSession", id: activeTimer.id });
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
  // ترتیب از بالا به پایین: جدول امتیاز، حلقه، دکمه‌ها، نتیجه.
  // آیکون‌ها با شکل‌شان فهمیده می‌شوند؛ متن کم است و ردیف آیکون‌ها
  // (کنترل، انتخاب برنده) هم‌قد و هم‌تراز می‌ماند.
  // ============================================================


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
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 shrink-0 rounded-full border bg-card"
          aria-expanded={showSettings}
          aria-label={t("تنظیمات", "Einstellungen")}
          title={t("تنظیمات", "Einstellungen")}
          onClick={() => setShowSettings((v) => !v)}
        >
          <Settings className="w-5 h-5" />
        </Button>
        <span className="text-xs bg-card border text-muted-foreground font-bold px-3 py-1.5 rounded-full">
          {currentMatchLabel} · {state.minutes} {t("دقیقه", "Minuten")}
          {extraMs > 0 && (
            <span className="text-emerald-600 dark:text-emerald-400">
              {" "}+{Math.round(extraMs / 60_000)} {t("دقیقه اضافه", "Min. extra")}
            </span>
          )}
        </span>
        <span
          className={`text-[11px] font-bold flex items-center gap-1.5 px-2.5 py-1.5 rounded-full ${
            twoGoalTeam
              ? "text-red-600 dark:text-red-400 bg-red-500/10"
              : "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
          }`}
        >
          {t("زنده", "Live")}
          <span
            className={`w-2 h-2 rounded-full ${twoGoalTeam ? "bg-red-500" : "bg-emerald-500 animate-pulse"}`}
            aria-hidden="true"
          />
        </span>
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
              title={t("در حالت تست، نتایج در آمار واقعی حساب نمی‌شوند", "Im Testmodus zählen Ergebnisse nicht für die echten Statistiken")}
            >
              <FlaskConical className="w-4 h-4" />
              {t("حالت تست", "Testmodus")}
              <span className="text-[11px] font-bold opacity-80">{testMode ? t("فعال", "An") : t("خاموش", "Aus")}</span>
            </Button>
          )}
          {canControl && (
            <Button
              variant={goalCounter ? "default" : "outline"}
              size="sm"
              className="w-full h-10 font-bold gap-1.5"
              disabled={cmd.isPending}
              onClick={() => runOp({ op: "goalCounter", on: !goalCounter })}
              title={t("با گل‌شمار، عدد گل‌ها روی گوشی همه دیده می‌شود و با ۲ گل تایمر خودش می‌ایستد", "Mit Torzähler sehen alle den Spielstand und der Timer stoppt bei 2 Toren")}
            >
              <Trophy className="w-4 h-4" />
              {t("گل‌شمار", "Torzähler")}
              <span className="text-[11px] font-bold opacity-80">{goalCounter ? t("فعال", "An") : t("خاموش", "Aus")}</span>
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
                      "این تایمر و همه نتایج آن کاملاً حذف شود؟ این کار برگشت ندارد.",
                      "Diese Timer-Sitzung mit allen Ergebnissen endgültig löschen? Das kann nicht rückgängig gemacht werden.",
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
      <div className="w-full bg-card border rounded-3xl px-4 py-4 sm:p-5 shadow-sm text-center space-y-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {([state.teamA, state.teamB] as const).map((team, idx) => {
            const style = TEAM_STYLE[idx as 0 | 1];
            const teamScore = idx === 0 ? scoreA : scoreB;
            const isTwoGoalTeam = !!twoGoalTeam && twoGoalTeam === team;
            const cell = (
              <div
                key={team}
                className={`min-w-0 flex flex-col items-center rounded-2xl px-1 py-1 transition-colors ${
                  isTwoGoalTeam
                    ? "bg-amber-400/20 ring-2 ring-amber-400"
                    : ""
                }`}
              >
                <div
                  className={`min-h-[3rem] flex items-center justify-center gap-1.5 font-black text-lg sm:text-xl break-words whitespace-normal leading-snug ${style.text}`}
                  title={team}
                >
                  <span className={`w-2.5 h-2.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
                  <span className="min-w-0 break-words">{team}</span>
                </div>
                <div className={`h-1.5 w-12 rounded-full ${style.bar}`} aria-hidden="true" />
                {goalCounter && (
                  <>
                    <div
                      className={`mt-2 text-4xl font-black tabular-nums leading-none ${
                        isTwoGoalTeam ? "text-amber-500" : style.text
                      }`}
                      aria-label={`${t("گل", "Tore")} ${team}: ${teamScore}`}
                    >
                      {teamScore}
                    </div>
                    {canControl && (
                      <div className="mt-2.5 flex items-center justify-center gap-2" dir="ltr">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 w-10 shrink-0 px-0"
                          disabled={
                            cmd.isPending ||
                            teamScore === 0 ||
                            (!!twoGoalTeam && !isTwoGoalTeam)
                          }
                          onClick={() => runScore(idx === 0 ? "A" : "B", -1)}
                          aria-label={t("کم کردن گل", "Tor abziehen")}
                          title={t("کم کردن گل", "Tor abziehen")}
                        >
                          <Minus className="w-5 h-5" />
                        </Button>
                        <Button
                          type="button"
                          className={`h-12 w-12 shrink-0 px-0 text-white ${style.button}`}
                          disabled={
                            cmd.isPending ||
                            teamScore >= 2 ||
                            !!twoGoalTeam ||
                            !gameStarted
                          }
                          onClick={() => runScore(idx === 0 ? "A" : "B", 1)}
                          aria-label={t("ثبت گل", "Tor eintragen")}
                          title={
                            !gameStarted
                              ? t("اول بازی را شروع کن.", "Starte zuerst das Spiel.")
                              : t("ثبت گل", "Tor eintragen")
                          }
                        >
                          <Plus className="w-6 h-6" />
                        </Button>
                      </div>
                    )}
                  </>
                )}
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
        {/* بازی بعد — بعد از ثبت نتیجه تایمر خودش آماده است و بازی
            بعد اینجا پیشنهاد می‌شود؛ قبل از بازی اول هم بازی اول را نشان می‌دهد. */}
        {nextGameReady && (
          <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl px-4 py-3 text-center space-y-0.5">
            <div className="text-sm font-black text-emerald-700 dark:text-emerald-400 break-words whitespace-normal leading-snug">
              ▶ {lastGame ? t("بازی بعد", "Nächstes Spiel") : t("بازی اول", "Erstes Spiel")}: {state.teamA}{" "}
              {t("در برابر", "gegen")} {state.teamB}
            </div>
            {lastGame && lastGame.winner !== DRAW && (
              <div className="text-[11px] font-bold text-muted-foreground">
                🏆 {lastGame.winner} {t("می‌ماند", "bleibt")}
              </div>
            )}
            {lastGame && lastGame.winner === DRAW && (
              <div className="text-[11px] font-bold text-muted-foreground">
                {t("مساوی شد — ترکیب جدید", "Unentschieden – neue Paarung")}
              </div>
            )}
          </div>
        )}
      </div>

      {/* حلقهٔ پیشرفت: با کم‌شدن زمان خالی می‌شود؛ سبز، دقیقهٔ آخر
          نارنجی، ۱۰ ثانیهٔ آخر و پایان با ۲ گل قرمز. دکمه‌های وقت
          اضافه سمت راست حلقه و داخل کادر صفحه‌اند؛ ستون خالی هم‌اندازه
          در سمت چپ، حلقه را دقیقاً وسط نگه می‌دارد و چیدمان نمی‌پرد. */}
      <div className="flex w-full items-start justify-center gap-1.5 sm:gap-2" dir="ltr">
        <div className="w-[60px] shrink-0 sm:w-[76px]" aria-hidden="true" />
        <div className="relative h-48 w-48 shrink-0 sm:h-60 sm:w-60">
          <svg
            className="h-full w-full -rotate-90"
            viewBox="0 0 200 200"
            role="img"
            aria-label={t("زمان باقی‌مانده", "Verbleibende Zeit")}
          >
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              strokeWidth="11"
              className="stroke-muted"
            />
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 88}
              strokeDashoffset={2 * Math.PI * 88 * (1 - ring.ratio)}
              className={`transition-[stroke-dashoffset,stroke] duration-100 ease-linear ${
                ring.phase === "red"
                  ? "stroke-red-500"
                  : ring.phase === "amber"
                    ? "stroke-amber-500"
                    : "stroke-emerald-500"
              }`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            <span
              className={`flex items-baseline justify-center font-black tracking-tight tabular-nums ${
                ring.phase === "red" ? "text-red-600 dark:text-red-400" : "text-foreground"
              }`}
              dir="ltr"
            >
              <span className="text-4xl sm:text-5xl">{formattedTime}</span>
              <span className="text-base font-bold text-muted-foreground sm:text-xl">
                .{String(centis).padStart(2, "0")}
              </span>
            </span>
            <span className="mt-1.5 text-xs font-bold text-muted-foreground">
              {twoGoalTeam
                ? t("پایان با ۲ گل!", "Ende durch 2 Tore!")
                : remMs === 0
                  ? t("سوت پایان!", "Abpfiff!")
                  : isRunning
                    ? t("در حال بازی...", "Spiel läuft...")
                    : gameStarted
                      ? t("متوقف شده", "Pausiert")
                      : t("آماده شروع", "Bereit zum Start")}
            </span>
          </div>
        </div>
        <div className="flex w-[60px] shrink-0 flex-col gap-2 pt-6 sm:w-[76px] sm:pt-8">
          {canControl &&
            ([1, 2] as const).map((m) => (
              <Button
                key={m}
                type="button"
                variant="outline"
                className="h-10 w-full rounded-full bg-card px-1 text-xs font-bold shadow-sm"
                disabled={cmd.isPending || !canAddTime || extraMs + m * 60_000 > MAX_EXTRA_MS}
                onClick={() => runAddTime(m)}
                aria-label={`${t("وقت اضافه", "Extrazeit")} +${m}`}
                title={t("وقت اضافه برای همین بازی", "Extrazeit nur für dieses Spiel")}
              >
                <span dir="ltr" className="inline-flex items-center gap-0.5">
                  <span>+{m}</span>
                  <span>{t("دقیقه", "Min")}</span>
                </span>
              </Button>
            ))}
        </div>
      </div>

      {/* نوار آخرین اقدام (مرحلهٔ ۴): نام مدیر + اقدام + ساعت بازی،
          برای همه زنده دیده می‌شود. دکمهٔ برگردان فقط برای مدیرها و
          فقط وقتی اقدام قابل برگشتی هست. ارتفاع نوار رزرو شده تا
          صفحه نپرد. */}
      <div className="flex min-h-11 w-full items-center">
        {(lastAction || (canControl && state.lastUndo)) && (
          <div className="flex w-full items-center gap-2 rounded-xl border bg-muted/50 px-3 py-1.5">
            <span className="flex-1 text-center text-[11px] font-bold text-muted-foreground break-words">
              {lastAction
                ? lastActionLabel
                : state.lastUndo?.kind === "score"
                  ? t("آخرین اقدام: ثبت گل", "Letzte Aktion: Tor")
                  : `${t("آخرین اقدام: وقت اضافه", "Letzte Aktion: Extrazeit")} +${state.lastUndo?.minutes ?? ""}`}
            </span>
            {canControl && state.lastUndo && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10 shrink-0 gap-1.5 font-bold"
                disabled={cmd.isPending}
                onClick={() => runOp({ op: "undo" })}
              >
                <Undo2 className="h-4 w-4" />
                {t("برگردان", "Rückgängig")}
              </Button>
            )}
          </div>
        )}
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
          {/* ردیف کنترل گرد: ریست | شروع/توقف بزرگ وسط | برگردان.
              ترتیب همیشه ثابت است؛ برگردان وقتی چیزی برای برگشت نیست
              غیرفعال می‌ماند تا دکمه‌ها جابه‌جا نشوند. تست سوت در
              تنظیمات ⚙️ است. */}
          <div className="flex w-full flex-col items-center gap-1.5">
            <div className="flex items-center justify-center gap-6" dir="ltr">
              <Button
                type="button"
                variant="outline"
                className="h-12 w-12 shrink-0 rounded-full bg-card px-0 shadow-sm"
                disabled={cmd.isPending}
                onClick={() => {
                  const started = state.running || remMs < totalMs;
                  if (started && !window.confirm(t("زمان بازی ریست شود؟", "Spielzeit wirklich zurücksetzen?"))) return;
                  runOp({ op: "resetClock" });
                }}
                aria-label={t("ریست زمان", "Zeit zurücksetzen")}
                title={t("ریست زمان", "Zeit zurücksetzen")}
              >
                <RotateCcw className="h-5 w-5" />
              </Button>

              <Button
                type="button"
                className={`h-16 w-16 shrink-0 rounded-full px-0 shadow-md ${
                  isRunning
                    ? "bg-foreground text-background hover:bg-foreground/90"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
                disabled={cmd.isPending || (!!twoGoalTeam && remMs > 0)}
                title={
                  twoGoalTeam && remMs > 0
                    ? t("بازی با ۲ گل تمام شده است؛ نتیجه را ثبت کن یا گل را اصلاح کن.", "Spiel durch 2 Tore beendet; Ergebnis speichern oder Tor korrigieren.")
                    : undefined
                }
                aria-label={
                  isRunning
                    ? t("توقف", "Pause")
                    : twoGoalTeam && remMs > 0
                      ? t("پایان با ۲ گل", "Ende: 2 Tore")
                      : remMs === 0
                        ? t("شروع دوباره", "Neu starten")
                        : t("شروع", "Start")
                }
                onClick={() => {
                  triggerHapticFeedback();
                  unlockAudio();
                  if (remMs === 0 && !isRunning) {
                    // یک ضربه در ۰۰:۰۰: ریست به مدت کامل + شروع فوری.
                    // انتخاب برنده بازی قبل نباید بماند.
                    warmUpTorch();
                    runOp({ op: "restart" });
                    return;
                  }
                  if (!isRunning) warmUpTorch();
                  runOp({ op: isRunning ? "pause" : "start" });
                }}
              >
                {isRunning ? (
                  <Pause className="h-7 w-7" />
                ) : (
                  <Play className="h-7 w-7 translate-x-0.5" />
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                className="h-12 w-12 shrink-0 rounded-full bg-card px-0 text-amber-600 shadow-sm dark:text-amber-400"
                disabled={cmd.isPending || !state.lastUndo}
                onClick={() => runOp({ op: "undo" })}
                aria-label={t("برگردان", "Rückgängig")}
                title={t("برگردان", "Rückgängig")}
              >
                <Undo2 className="h-5 w-5" />
              </Button>
            </div>
            <span className="text-[11px] font-bold text-muted-foreground">
              {isRunning
                ? t("توقف", "Pause")
                : twoGoalTeam && remMs > 0
                  ? t("پایان با ۲ گل", "Ende: 2 Tore")
                  : remMs === 0
                    ? t("شروع دوباره", "Neu starten")
                    : gameStarted
                      ? t("ادامه بازی", "Weiter spielen")
                      : t("شروع بازی", "Spiel starten")}
            </span>
          </div>

          {/* کارت نتیجه — در ۰۰:۰۰، یا وسط بازیِ شروع‌شده با تأیید مدیر
              (مثلاً برد با ۲ گل وقتی گل‌شمار خاموش است؛ سرور هم همین را
              اجبار می‌کند). برنده یا مساوی فقط با سه دکمه آیکون‌دار و
              هم‌عرض انتخاب می‌شود؛ بدون گل و بدون عدد. بعد از ثبت،
              سرور تایمر را خودش به مدت کامل ریست می‌کند و بازی بعد
              بالای صفحه پیشنهاد می‌شود. */}
          <div className="w-full bg-card border rounded-3xl p-4 shadow-sm space-y-3">
            <div className="text-xs font-bold text-center text-muted-foreground flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t("ثبت نتیجه", "Ergebnis erfassen")} {currentMatchLabel}
            </div>
            {twoGoalTeam && (
              <div className="rounded-xl border border-amber-400 bg-amber-400/15 px-3 py-2.5 text-center text-sm font-black text-amber-700 dark:text-amber-300 break-words">
                🏆 {t("برنده:", "Gewinner:")} {twoGoalTeam}
              </div>
            )}
            {/* سه دکمه هم‌عرض و هم‌قد: 🏆 تیم برنده، ⚖️ مساوی. فقط
                آیکون + نام کوتاه؛ نام بلند می‌شکند ولی هر سه دکمه
                همیشه هم‌تراز می‌مانند و از کادر بیرون نمی‌زنند. */}
            <div className="grid min-w-0 w-full grid-cols-3 gap-1.5 sm:gap-2 items-stretch">
              {([state.teamA, state.teamB] as const).map((team, idx) => {
                const isWinner = effectiveWinner === team;
                const teamBtn = (
                  <Button
                    key={team}
                    type="button"
                    variant={isWinner ? "default" : "outline"}
                    className={`min-h-14 h-full min-w-0 py-2 px-1.5 font-bold gap-1.5 text-xs sm:text-sm whitespace-normal leading-tight text-center ${
                      isWinner ? "bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-400" : ""
                    }`}
                    aria-pressed={isWinner}
                    disabled={cmd.isPending || !gameStarted || (!!twoGoalTeam && !isWinner)}
                    onClick={() => {
                      // اعلام برنده ساعت را روی سرور متوقف می‌کند؛
                      // زدن دوباره انتخاب را برمی‌دارد (ساعت متوقف
                      // می‌ماند، Play ادامه می‌دهد).
                      runOp({ op: "selectWinner", winner: state.selectedWinner === team ? "" : team });
                    }}
                  >
                    <Trophy className="w-4 h-4 shrink-0" />
                    <span className="break-words whitespace-normal leading-snug min-w-0">{team}</span>
                  </Button>
                );
                return idx === 0 ? (
                  <div key="winner-row" className="contents">
                    {teamBtn}
                    <Button
                      type="button"
                      variant={effectiveWinner === DRAW ? "default" : "outline"}
                      className={`min-h-14 h-full min-w-0 px-1.5 font-bold gap-1 text-[11px] sm:text-xs whitespace-normal leading-tight text-center ${
                        effectiveWinner === DRAW ? "bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-400" : ""
                      }`}
                      aria-pressed={effectiveWinner === DRAW}
                      disabled={cmd.isPending || !gameStarted || !!twoGoalTeam}
                      onClick={() => {
                        runOp({
                          op: "selectWinner",
                          winner: state.selectedWinner === DRAW ? "" : DRAW,
                        });
                      }}
                    >
                      <Scale className="w-4 h-4 shrink-0" />
                      {t("مساوی", "Unentschieden")}
                    </Button>
                  </div>
                ) : (
                  teamBtn
                );
              })}
            </div>
            {canSubmitResult && (
              <p className="text-[11px] text-muted-foreground text-center">
                {effectiveWinner === DRAW
                  ? t("مساوی انتخاب شده است.", "Unentschieden ausgewählt.")
                  : winnerName
                    ? `${t("برنده:", "Gewinner:")} ${winnerName}`
                    : t("برنده یا مساوی را انتخاب کن.", "Wähle Gewinner oder Unentschieden.")}
              </p>
            )}
            {/* شیر یا خط، بازی اول مساوی (فقط ۳ تیم): مدیر با سکه تعیین
                می‌کند کدام تیم در زمین بماند. */}
            {canSubmitResult && firstGameDraw && (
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
              className={`h-13 w-full font-bold gap-2 ${
                canSubmitResult && effectiveWinner && !needsCoinToss
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md"
                  : "bg-muted text-muted-foreground"
              }`}
              disabled={cmd.isPending || !canSubmitResult || needsCoinToss || !effectiveWinner}
              title={
                needsCoinToss
                  ? t("اول با شیر یا خط تعیین کن کدام تیم بماند.", "Bestimme zuerst per Münzwurf, welches Team bleibt.")
                  : !canSubmitResult
                    ? t("اول بازی را شروع کن؛ نتیجه وسط بازی یا در ۰۰:۰۰ ثبت می‌شود.", "Starte zuerst das Spiel; das Ergebnis kann während des Spiels oder bei 00:00 gespeichert werden.")
                    : !effectiveWinner
                      ? t("اول برنده یا مساوی را انتخاب کن.", "Wähle zuerst Gewinner oder Unentschieden.")
                      : undefined
              }
              onClick={() => {
                // ثبت وسط بازی با گل‌شمار خاموش یک تأییدیه می‌خواهد
                // تا دست اشتباهی بازی را نبندد. با گل‌شمار روشن،
                // پایان با ۲ گل خودش مشخص است و تأییدیه لازم نیست.
                if (
                  isEarlyResult &&
                  !goalCounter &&
                  !window.confirm(
                    t(
                      "زمان بازی هنوز تمام نشده است. بازی همین حالا تمام شود و نتیجه ثبت شود؟",
                      "Die Spielzeit ist noch nicht abgelaufen. Spiel jetzt beenden und Ergebnis speichern?",
                    ),
                  )
                )
                  return;
                runOp({
                  op: "result",
                  winner: effectiveWinner,
                  ...(firstGameDraw && coinTossStay ? { stays: coinTossStay } : {}),
                  ...(isEarlyResult && !goalCounter ? { earlyWin: true } : {}),
                });
              }}
            >
              <Check className="w-5 h-5 shrink-0" />
              {twoGoalTeam
                ? t("ثبت نتیجه و شروع بازی بعدی", "Ergebnis speichern & nächstes Spiel")
                : t("ثبت نتیجه و چرخش تیم‌ها", "Ergebnis speichern & rotieren")}
            </Button>

            {/* نوار تیم بعدی: از صف انتظار سرور می‌آید؛ توپ با تیم
                تازه‌وارد است. صف کامل با ترتیب نشان داده می‌شود. */}
            {(nextTeam || ballTeam) && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-3 text-xs">
                {nextTeam ? (
                  <span className="font-bold text-muted-foreground">
                    {t("بازی بعدی:", "Nächstes Spiel:")}{" "}
                    <span className="font-black text-foreground break-words">{nextTeam}</span>{" "}
                    {t("در انتظار", "wartet")}
                    {state.queue.length > 1 && (
                      <span className="font-bold text-muted-foreground" dir="ltr">
                        {" "}({state.queue.join(" → ")})
                      </span>
                    )}
                  </span>
                ) : (
                  <span />
                )}
                {ballTeam && (
                  <span className="font-bold text-muted-foreground">
                    ⚽ {t("توپ با", "Ball bei")}{" "}
                    <span className="font-black text-foreground break-words">{ballTeam}</span>
                  </span>
                )}
              </div>
            )}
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
        <>
          {(nextTeam || ballTeam) && (
            <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border bg-card px-4 py-3 text-xs shadow-sm">
              {nextTeam ? (
                <span className="font-bold text-muted-foreground">
                  {t("بازی بعدی:", "Nächstes Spiel:")}{" "}
                  <span className="font-black text-foreground break-words">{nextTeam}</span>{" "}
                  {t("در انتظار", "wartet")}
                </span>
              ) : (
                <span />
              )}
              {ballTeam && (
                <span className="font-bold text-muted-foreground">
                  ⚽ {t("توپ با", "Ball bei")}{" "}
                  <span className="font-black text-foreground break-words">{ballTeam}</span>
                </span>
              )}
            </div>
          )}
          <div className="w-full text-center text-xs text-muted-foreground bg-muted/40 border rounded-xl p-3 flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            {t("زمان و نتایج به صورت زنده با گوشی مدیر تیم هماهنگ است.", "Zeit und Ergebnisse werden live mit dem Gerät des Teamadmins synchronisiert.")}
          </div>
        </>
      )}

    </div>
  );
}
