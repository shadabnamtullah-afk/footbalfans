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
  Goal as GoalIcon,
  Trash2,
  Lock,
  Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/team/shared";
import { getTimers, timerCommand } from "@/lib/team/functions";
import { teamOptions } from "@/lib/team/queries";
import {
  DRAW,
  remainingAt,
  teamStats,
  topScorers,
  type TimerOp,
} from "@/lib/team/timer";

export const Route = createFileRoute("/_team/timer")({
  component: TimerPage,
});

// ==========================================
// ۱. صدای سوت داور ممتد (تا زمان قطع دستی)
// ==========================================
let activeWhistleInterval: ReturnType<typeof setInterval> | null = null;
let activeAudioCtx: AudioContext | null = null;

function stopWhistle() {
  if (activeWhistleInterval) {
    clearInterval(activeWhistleInterval);
    activeWhistleInterval = null;
  }
  if (activeAudioCtx) {
    activeAudioCtx.close().catch(() => {});
    activeAudioCtx = null;
  }
}

function playWhistle(loopUntilStopped = false) {
  stopWhistle();

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    activeAudioCtx = ctx;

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

const GAME_NAMES = [
  "بازی اول",
  "بازی دوم",
  "بازی سوم",
  "بازی چهارم",
  "بازی پنجم",
  "بازی ششم",
  "بازی هفتم",
  "بازی هشتم",
  "بازی نهم",
  "بازی دهم",
  "بازی یازدهم",
  "بازی دوازدهم",
];

// ==========================================
// ۲. کامپوننت اصلی تایمر زنده چندگانه
// ==========================================
function TimerPage() {
  const qc = useQueryClient();
  const action = useAction();
  const { data: teamData } = useSuspenseQuery(teamOptions);

  const timersQuery = useQuery({
    queryKey: ["live-timers"],
    queryFn: () => getTimers(),
    refetchInterval: 2000,
  });

  const cmd = useMutation({
    mutationFn: timerCommand,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["live-timers"] });
    },
  });

  const [selectedTimerId, setSelectedTimerId] = useState<string | null>(null);
  const [newTimerName, setNewTimerName] = useState("");
  const [showCreateTimer, setShowCreateTimer] = useState(false);

  const [view, setView] = useState<"auto" | "setup" | "summary">("auto");
  const [minutesInput, setMinutesInput] = useState(7);
  const [teamInputs, setTeamInputs] = useState(["تیم قرمز", "تیم آبی", "", ""]);

  const [goalPlayerId, setGoalPlayerId] = useState("");
  const [goalTeam, setGoalTeam] = useState("");
  const [sharedSuccess, setSharedSuccess] = useState(false);

  const [now, setNow] = useState(() => Date.now());
  const [isWhistling, setIsWhistling] = useState(false);
  const prevRunningRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const timers = timersQuery.data?.timers ?? [];
  const canControl = timersQuery.data?.canControl ?? false;
  const serverOffset = timersQuery.data ? timersQuery.data.serverNow - Date.now() : 0;

  const activeTimer =
    timers.find((t) => t.id === selectedTimerId) ?? timers[0] ?? null;
  const state = activeTimer?.state ?? null;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    return () => stopWhistle();
  }, []);

  const remMs = state ? remainingAt(state, now + serverOffset) : 0;
  const isRunning = !!state?.running && remMs > 0;

  useEffect(() => {
    if (prevRunningRef.current && state?.running && remMs === 0) {
      setIsWhistling(true);
      playWhistle(true);
    }
    prevRunningRef.current = isRunning;
  }, [isRunning, remMs, state?.running]);

  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        if ("wakeLock" in navigator && isRunning) {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        }
      } catch {}
    };
    if (isRunning) {
      requestWakeLock();
    } else if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
    return () => {
      if (wakeLockRef.current) wakeLockRef.current.release().catch(() => {});
    };
  }, [isRunning]);

  useEffect(() => {
    if (state?.teamA && (!goalTeam || (goalTeam !== state.teamA && goalTeam !== state.teamB))) {
      setGoalTeam(state.teamA);
    }
  }, [state?.teamA, state?.teamB, goalTeam]);

  const handleStopWhistle = () => {
    stopWhistle();
    setIsWhistling(false);
  };

  const runOp = (op: TimerOp) => {
    if (!activeTimer || !canControl) return;
    handleStopWhistle();
    setSharedSuccess(false);
    cmd.mutate({ kind: "op", id: activeTimer.id, op });
  };

  const handleCreateFirstTimer = async () => {
    const name = newTimerName.trim() || "زمین اصلی";
    await cmd.mutateAsync({ kind: "create", name });
    setNewTimerName("");
    setShowCreateTimer(false);
  };

  if (timersQuery.isLoading) {
    return (
      <div className="max-w-md mx-auto py-12 text-center text-muted-foreground">
        در حال اتصال به تایمر زنده...
      </div>
    );
  }

  if (!activeTimer || !state) {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-8 px-4 text-center">
        <div className="bg-card border rounded-2xl p-6 space-y-4 shadow-sm">
          <Radio className="w-10 h-10 text-primary mx-auto animate-pulse" />
          <h1 className="text-xl font-extrabold">تایمر زنده مسابقات</h1>
          <p className="text-sm text-muted-foreground">
            {canControl
              ? "برای شروع مسابقات امروز، اولین تایمر زمین را بسازید تا همه اعضا به صورت زنده آن را ببینند."
              : "هنوز تایمری توسط مدیر تیم فعال نشده است. به محض شروع بازی، زمان و نتایج به صورت زنده اینجا نمایش داده می‌شود."}
          </p>
          {canControl && (
            <div className="space-y-2 pt-2">
              <input
                type="text"
                value={newTimerName}
                onChange={(e) => setNewTimerName(e.target.value)}
                placeholder="نام تایمر (مثلاً زمین ۱)"
                className="w-full h-11 px-3 rounded-xl border bg-background text-sm text-center"
              />
              <Button
                size="lg"
                className="w-full h-12 font-bold"
                disabled={cmd.isPending}
                onClick={handleCreateFirstTimer}
              >
                <Plus className="w-5 h-5" />
                ساخت تایمر زنده
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const approvedMembers = teamData.members.filter((m) => m.status === "approved");
  const isConfigured = state.teams.length >= 2;
  const effectiveView =
    view === "auto" ? (isConfigured ? "match" : "setup") : view;

  const totalSeconds = Math.ceil(remMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const formattedTime = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const currentMatchIndex = state.history.length;
  const currentMatchLabel =
    currentMatchIndex < GAME_NAMES.length
      ? GAME_NAMES[currentMatchIndex]
      : `بازی ${currentMatchIndex + 1}`;

  const stats = teamStats(state);
  const scorers = topScorers(state);
  const topWinsTeam = stats[0];
  const topStreakTeam = [...stats].sort((a, b) => b.maxStreak - a.maxStreak)[0];

  const goalsA = state.goals.filter((g) => g.team === state.teamA).length;
  const goalsB = state.goals.filter((g) => g.team === state.teamB).length;

  const handleShareToWall = async () => {
    if (state.history.length === 0 || action.isPending) return;

    const lines = [
      `📊 نتایج زنده مسابقات امروز (${activeTimer.name} - ${state.history.length} بازی):`,
      `🏆 بیشترین برد: ${topWinsTeam?.team} (${topWinsTeam?.wins} برد)`,
      `🔥 بیشترین برد متوالی: ${topStreakTeam?.team} (${topStreakTeam?.maxStreak} برد پشت سر هم)`,
      ...(scorers.length > 0
        ? [
            `⚽ بهترین گلزنان: ${scorers
              .slice(0, 3)
              .map((sc) => {
                const name =
                  teamData.members.find((m) => m.id === sc.userId)?.full_name ?? "بازیکن";
                return `${name} (${sc.goals} گل)`;
              })
              .join("، ")}`,
          ]
        : []),
      ``,
      `جدول کامل:`,
      ...stats.map(
        (s, idx) =>
          `${idx + 1}. ${s.team}: ${s.wins} برد | ${s.draws} مساوی | ${s.losses} باخت (متوالی: ${s.maxStreak})`
      ),
    ];

    try {
      await action.mutateAsync({
        action: "message",
        body: lines.join("\n"),
      });
      setSharedSuccess(true);
    } catch {}
  };

  const TimerSwitcher = () => (
    <div className="w-full flex items-center gap-1.5 overflow-x-auto pb-1">
      {timers.map((t) => (
        <Button
          key={t.id}
          size="sm"
          variant={t.id === activeTimer.id ? "default" : "outline"}
          className="rounded-full text-xs shrink-0 gap-1.5"
          onClick={() => {
            setSelectedTimerId(t.id);
            setView("auto");
          }}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              t.state.running ? "bg-emerald-400 animate-ping" : "bg-muted-foreground/40"
            }`}
          />
          {t.name}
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
          تایمر جدید
        </Button>
      )}
    </div>
  );

  // ==========================================
  // صفحه ۱: تنظیمات شروع روز
  // ==========================================
  if (effectiveView === "setup") {
    const validTeams = Array.from(
      new Set(teamInputs.map((t) => t.trim()).filter((t) => t.length > 0))
    );

    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-3 px-4">
        <TimerSwitcher />

        {showCreateTimer && canControl && (
          <div className="bg-card border rounded-xl p-3 flex gap-2">
            <input
              type="text"
              value={newTimerName}
              onChange={(e) => setNewTimerName(e.target.value)}
              placeholder="نام تایمر جدید (مثلاً زمین ۲)"
              className="flex-1 h-9 px-3 rounded-lg border bg-background text-sm"
            />
            <Button size="sm" onClick={handleCreateFirstTimer} disabled={cmd.isPending}>
              ایجاد
            </Button>
          </div>
        )}

        <div className="text-center">
          <h1 className="text-xl font-extrabold">تنظیمات روز مسابقه ({activeTimer.name})</h1>
          <p className="text-xs text-muted-foreground mt-1">
            در حالت ۴ تیمه، با نتیجه مساوی هر دو تیم خارج شده و ۲ تیم منتظر وارد زمین می‌شوند
          </p>
        </div>

        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="text-sm font-bold text-center">مدت زمان هر بازی (دقیقه)</div>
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
                {preset} دقیقه
              </Button>
            ))}
          </div>
        </div>

        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-2.5">
          <div className="text-sm font-bold">نام تیم‌ها (۲ تا ۴ تیم)</div>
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
              }}
              placeholder={
                idx < 2 ? `نام تیم ${idx + 1} (الزامی)` : `نام تیم ${idx + 1} (اختیاری)`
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
            onClick={() => {
              runOp({ op: "configure", minutes: minutesInput, teams: validTeams });
              setView("match");
            }}
          >
            شروع مسابقات ({validTeams.length} تیم)
          </Button>
        ) : (
          <div className="text-center text-xs text-muted-foreground bg-muted/50 p-3 rounded-xl flex items-center justify-center gap-1.5">
            <Lock className="w-4 h-4" />
            فقط مدیر تیم می‌تواند بازی را تنظیم و شروع کند.
          </div>
        )}

        {isConfigured && (
          <Button variant="ghost" size="sm" onClick={() => setView("match")}>
            بازگشت به زمین مسابقه ←
          </Button>
        )}
      </div>
    );
  }

  // ==========================================
  // صفحه ۳: جدول نتایج و بهترین گلزنان
  // ==========================================
  if (effectiveView === "summary") {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4 py-3 px-4">
        <TimerSwitcher />

        <div className="text-center">
          <h1 className="text-xl font-extrabold">جدول نتایج و گلزنان</h1>
          <p className="text-xs text-muted-foreground">
            مجموع بازی‌های انجام شده: {state.history.length} بازی
          </p>
        </div>

        {state.history.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 text-center">
              <Trophy className="w-6 h-6 text-amber-500 mx-auto mb-1" />
              <div className="text-[11px] text-muted-foreground">بیشترین برد</div>
              <div className="text-base font-black mt-0.5">{topWinsTeam?.team}</div>
              <div className="text-xs font-bold text-amber-600 mt-0.5">
                {topWinsTeam?.wins} پیروزی
              </div>
            </div>

            <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-3.5 text-center">
              <Flame className="w-6 h-6 text-orange-500 mx-auto mb-1" />
              <div className="text-[11px] text-muted-foreground">بیشترین برد متوالی</div>
              <div className="text-base font-black mt-0.5">{topStreakTeam?.team}</div>
              <div className="text-xs font-bold text-orange-600 mt-0.5">
                {topStreakTeam?.maxStreak} برد پشت سر هم
              </div>
            </div>
          </div>
        )}

        <div className="bg-card border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-sm text-right">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="p-2.5">تیم</th>
                <th className="p-2.5 text-center">برد</th>
                <th className="p-2.5 text-center">مساوی</th>
                <th className="p-2.5 text-center">باخت</th>
                <th className="p-2.5 text-center">متوالی</th>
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
            بهترین گلزنان امروز
          </div>
          {scorers.length > 0 ? (
            <div className="divide-y">
              {scorers.map((sc, i) => {
                const player = teamData.members.find((m) => m.id === sc.userId);
                return (
                  <div key={sc.userId} className="py-2 flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {i + 1}. {player?.full_name ?? "بازیکن"}
                    </span>
                    <span className="font-black text-emerald-600 bg-emerald-500/10 px-2.5 py-0.5 rounded-full text-xs">
                      {sc.goals} گل ⚽
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground text-center py-2">
              هنوز گلی ثبت نشده است.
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
                نتایج در رختکن تیم منتشر شد!
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                اشتراک‌گذاری نتایج در رختکن تیم
              </>
            )}
          </Button>
        )}

        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            variant="secondary"
            className="h-11 font-bold"
            onClick={() => setView("match")}
          >
            بازگشت به زمین مسابقه
          </Button>

          {canControl && (
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 h-11 text-destructive hover:text-destructive gap-1.5"
                onClick={() => {
                  runOp({ op: "newDay" });
                  setView("setup");
                }}
              >
                <RefreshCw className="w-4 h-4" />
                شروع روز جدید
              </Button>
              {timers.length > 1 && (
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 text-destructive"
                  title="حذف این تایمر"
                  onClick={() => {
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

  // ==========================================
  // صفحه ۲: زمین مسابقه زنده (Live Match)
  // ==========================================
  return (
    <div className="max-w-md mx-auto flex flex-col items-center gap-3.5 py-3 px-4 select-none">
      <TimerSwitcher />

      {showCreateTimer && canControl && (
        <div className="w-full bg-card border rounded-xl p-3 flex gap-2">
          <input
            type="text"
            value={newTimerName}
            onChange={(e) => setNewTimerName(e.target.value)}
            placeholder="نام تایمر جدید (مثلاً زمین ۲)"
            className="flex-1 h-9 px-3 rounded-lg border bg-background text-sm"
          />
          <Button size="sm" onClick={handleCreateFirstTimer} disabled={cmd.isPending}>
            ایجاد
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between w-full">
        {canControl ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setMinutesInput(state.minutes);
              setTeamInputs([
                state.teams[0] ?? "",
                state.teams[1] ?? "",
                state.teams[2] ?? "",
                state.teams[3] ?? "",
              ]);
              setView("setup");
            }}
            className="gap-1 px-2"
          >
            <Settings className="w-4 h-4" />
            تنظیمات
          </Button>
        ) : (
          <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1 bg-emerald-500/10 px-2.5 py-1 rounded-full">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            پخش زنده
          </span>
        )}

        <span className="text-xs bg-primary/10 text-primary font-bold px-3 py-1 rounded-full">
          {currentMatchLabel} ({state.minutes} دقیقه)
        </span>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setView("summary")}
          className="gap-1 font-bold px-2.5"
        >
          <Trophy className="w-4 h-4 text-amber-500" />
          جدول ({state.history.length})
        </Button>
      </div>

      <div className="grid grid-cols-3 items-center w-full bg-card border rounded-2xl p-3 shadow-sm text-center">
        <div>
          <div className="text-xs text-muted-foreground">تیم اول</div>
          <div className="font-black text-base truncate mt-0.5">{state.teamA}</div>
          <div className="text-2xl font-black text-primary mt-1">{goalsA}</div>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs font-bold text-muted-foreground">VS</span>
          {state.queue.length > 0 && (
            <span className="text-[10px] text-muted-foreground mt-1 bg-muted px-2 py-0.5 rounded-full">
              نوبت بعدی: {state.queue[0]}
            </span>
          )}
        </div>

        <div>
          <div className="text-xs text-muted-foreground">تیم دوم</div>
          <div className="font-black text-base truncate mt-0.5">{state.teamB}</div>
          <div className="text-2xl font-black text-primary mt-1">{goalsB}</div>
        </div>
      </div>

      <div
        className={`w-48 h-48 rounded-full border-8 flex flex-col items-center justify-center shadow-md transition-colors ${
          remMs === 0
            ? "border-destructive bg-destructive/10 text-destructive animate-pulse"
            : isRunning
            ? "border-primary bg-primary/5 text-foreground"
            : "border-muted bg-card text-foreground"
        }`}
      >
        <span className="text-5xl font-black tracking-wider font-mono" dir="ltr">
          {formattedTime}
        </span>
        <span className="text-xs text-muted-foreground mt-2">
          {remMs === 0 ? "سوت پایان!" : isRunning ? "در حال بازی..." : "آماده شروع"}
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
          قطع صدای سوت
        </Button>
      )}

      {canControl ? (
        <>
          <div className="flex items-center gap-2 w-full">
            <Button
              size="lg"
              className="flex-1 h-12 text-base font-bold gap-2"
              variant={isRunning ? "secondary" : "default"}
              disabled={cmd.isPending}
              onClick={() => runOp({ op: isRunning ? "pause" : "start" })}
            >
              {isRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              {isRunning ? "توقف" : "شروع"}
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-12 px-3.5"
              disabled={cmd.isPending}
              onClick={() => runOp({ op: "resetClock" })}
              title="ریست زمان"
            >
              <RotateCcw className="w-5 h-5" />
            </Button>

            {state.undo.length > 0 && (
              <Button
                size="lg"
                variant="outline"
                className="h-12 px-3.5 text-amber-600 border-amber-500/40"
                disabled={cmd.isPending}
                onClick={() => runOp({ op: "undo" })}
                title="بازگشت (Undo)"
              >
                <Undo2 className="w-5 h-5" />
              </Button>
            )}

            <Button
              size="lg"
              variant="outline"
              className="h-12 px-3.5"
              onClick={() => playWhistle(false)}
              title="تست سوت"
            >
              <Volume2 className="w-5 h-5" />
            </Button>
          </div>

          <div className="w-full bg-card border rounded-2xl p-3 space-y-2 shadow-sm">
            <div className="text-xs font-bold text-muted-foreground flex items-center gap-1">
              <GoalIcon className="w-3.5 h-3.5 text-emerald-600" />
              ثبت گل (اضافه شدن به جدول گلزنان):
            </div>
            <div className="flex gap-1.5">
              <select
                value={goalTeam || state.teamA}
                onChange={(e) => setGoalTeam(e.target.value)}
                className="h-10 px-2 rounded-xl border bg-background text-xs font-bold w-28 shrink-0"
              >
                <option value={state.teamA}>{state.teamA}</option>
                <option value={state.teamB}>{state.teamB}</option>
              </select>

              <select
                value={goalPlayerId}
                onChange={(e) => setGoalPlayerId(e.target.value)}
                className="h-10 px-2 rounded-xl border bg-background text-xs flex-1 min-w-0"
              >
                <option value="">انتخاب گلزن...</option>
                {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>

              <Button
                size="sm"
                className="h-10 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
                disabled={!goalPlayerId || cmd.isPending}
                onClick={() => {
                  if (!goalPlayerId) return;
                  runOp({
                    op: "goal",
                    goal: { userId: goalPlayerId, team: goalTeam || state.teamA },
                  });
                  setGoalPlayerId("");
                }}
              >
                +۱ گل
              </Button>
            </div>
          </div>

          <div className="w-full bg-muted/40 border rounded-2xl p-3 space-y-2">
            <div className="text-xs font-bold text-center text-muted-foreground flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              ثبت نتیجه {currentMatchLabel} و چرخش تیم‌ها:
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="outline"
                disabled={cmd.isPending}
                className="h-11 font-bold text-xs px-1 truncate hover:bg-primary hover:text-primary-foreground"
                onClick={() => runOp({ op: "result", winner: state.teamA })}
              >
                برد {state.teamA}
              </Button>
              <Button
                variant="outline"
                disabled={cmd.isPending}
                className="h-11 font-bold text-xs px-1"
                onClick={() => runOp({ op: "result", winner: DRAW })}
              >
                مساوی
              </Button>
              <Button
                variant="outline"
                disabled={cmd.isPending}
                className="h-11 font-bold text-xs px-1 truncate hover:bg-primary hover:text-primary-foreground"
                onClick={() => runOp({ op: "result", winner: state.teamB })}
              >
                برد {state.teamB}
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="w-full text-center text-xs text-muted-foreground bg-muted/40 border rounded-xl p-3 flex items-center justify-center gap-1.5">
          <Lock className="w-3.5 h-3.5" />
          زمان و نتایج به صورت زنده با گوشی مدیر تیم هماهنگ است.
        </div>
      )}

      {scorers.length > 0 && (
        <div className="w-full bg-card border rounded-2xl p-3 space-y-1.5">
          <div className="text-xs font-bold text-muted-foreground">⚽ گلزنان برتر امروز</div>
          <div className="flex flex-wrap gap-1.5">
            {scorers.slice(0, 5).map((sc) => {
              const name =
                teamData.members.find((m) => m.id === sc.userId)?.full_name ?? "بازیکن";
              return (
                <span
                  key={sc.userId}
                  className="text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold px-2.5 py-1 rounded-full"
                >
                  {name}: {sc.goals}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
