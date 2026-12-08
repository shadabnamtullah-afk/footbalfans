import { useState, useEffect, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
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
  Coins,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/team/shared";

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

// ==========================================
// ۲. ساختار داده‌ها
// ==========================================
type MatchRecord = {
  matchNumber: number;
  teamA: string;
  teamB: string;
  winner: string | "DRAW";
};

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

const STORAGE_KEY = "footballfans_matchday_v2";

// ==========================================
// ۳. کامپوننت اصلی
// ==========================================
function TimerPage() {
  const action = useAction();

  const [step, setStep] = useState<"setup" | "match" | "summary">("setup");
  const [minutes, setMinutes] = useState(7);
  const [teamInputs, setTeamInputs] = useState(["تیم قرمز", "تیم آبی", "", ""]);
  const [activeTeams, setActiveTeams] = useState<string[]>([]);

  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [longerOnPitch, setLongerOnPitch] = useState<string>("");

  const [coinModalOpen, setCoinModalOpen] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [coinWinner, setCoinWinner] = useState<string | null>(null);

  const [history, setHistory] = useState<MatchRecord[]>([]);
  const [sharedSuccess, setSharedSuccess] = useState(false);

  const [secondsLeft, setSecondsLeft] = useState(7 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [isWhistling, setIsWhistling] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const data = JSON.parse(saved);
        if (data.activeTeams?.length >= 2) {
          setMinutes(data.minutes || 7);
          setTeamInputs(data.teamInputs || ["تیم قرمز", "تیم آبی", "", ""]);
          setActiveTeams(data.activeTeams);
          setTeamA(data.teamA || data.activeTeams[0]);
          setTeamB(data.teamB || data.activeTeams[1]);
          setLongerOnPitch(data.longerOnPitch || data.activeTeams[0]);
          setHistory(data.history || []);
          setSecondsLeft((data.minutes || 7) * 60);
          setStep(data.step || "match");
        }
      }
    } catch {}
    return () => stopWhistle();
  }, []);

  useEffect(() => {
    if (activeTeams.length >= 2) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          step,
          minutes,
          teamInputs,
          activeTeams,
          teamA,
          teamB,
          longerOnPitch,
          history,
        })
      );
    }
  }, [step, minutes, teamInputs, activeTeams, teamA, teamB, longerOnPitch, history]);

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
    if (!isRunning) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          setIsWhistling(true);
          playWhistle(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning]);

  const handleStopWhistle = () => {
    stopWhistle();
    setIsWhistling(false);
  };

  const handleStartDay = () => {
    handleStopWhistle();
    const validTeams = teamInputs.map((t) => t.trim()).filter((t) => t.length > 0);
    const uniqueTeams = Array.from(new Set(validTeams));
    if (uniqueTeams.length < 2) return;

    setActiveTeams(uniqueTeams);
    setTeamA(uniqueTeams[0]!);
    setTeamB(uniqueTeams[1]!);
    setLongerOnPitch(uniqueTeams[0]!);
    setSecondsLeft(minutes * 60);
    setIsRunning(false);
    setSharedSuccess(false);
    setStep("match");
  };

  const getNextWaitingTeam = (stayingTeam: string, leavingTeam: string) => {
    const leavingIdx = activeTeams.indexOf(leavingTeam);
    for (let i = 1; i <= activeTeams.length; i++) {
      const candidate = activeTeams[(leavingIdx + i) % activeTeams.length];
      if (candidate !== stayingTeam && candidate !== leavingTeam) {
        return candidate;
      }
    }
    return leavingTeam;
  };

  const handleRecordResult = (winner: string | "DRAW") => {
    handleStopWhistle();
    setSharedSuccess(false);

    if (winner === "DRAW" && activeTeams.length === 4) {
      setCoinWinner(null);
      setIsFlipping(false);
      setCoinModalOpen(true);
      return;
    }

    const newRecord: MatchRecord = {
      matchNumber: history.length + 1,
      teamA,
      teamB,
      winner,
    };
    setHistory((prev) => [...prev, newRecord]);

    if (activeTeams.length === 3) {
      if (winner === teamA) {
        const nextTeam = getNextWaitingTeam(teamA, teamB);
        setTeamB(nextTeam!);
        setLongerOnPitch(teamA);
      } else if (winner === teamB) {
        const nextTeam = getNextWaitingTeam(teamB, teamA);
        setTeamA(nextTeam!);
        setLongerOnPitch(teamB);
      } else {
        const staying = longerOnPitch === teamA ? teamB : teamA;
        const leaving = longerOnPitch === teamA ? teamA : teamB;
        const nextTeam = getNextWaitingTeam(staying, leaving);
        if (leaving === teamA) {
          setTeamA(nextTeam!);
        } else {
          setTeamB(nextTeam!);
        }
        setLongerOnPitch(staying);
      }
    } else if (activeTeams.length === 4) {
      if (winner === teamA) {
        const nextTeam = getNextWaitingTeam(teamA, teamB);
        setTeamB(nextTeam!);
        setLongerOnPitch(teamA);
      } else if (winner === teamB) {
        const nextTeam = getNextWaitingTeam(teamB, teamA);
        setTeamA(nextTeam!);
        setLongerOnPitch(teamB);
      }
    }

    setIsRunning(false);
    setSecondsLeft(minutes * 60);
  };

  const handleConfirmFourTeamDraw = (stayingTeam: string) => {
    handleStopWhistle();
    const newRecord: MatchRecord = {
      matchNumber: history.length + 1,
      teamA,
      teamB,
      winner: "DRAW",
    };
    setHistory((prev) => [...prev, newRecord]);

    const waitingTeams = activeTeams.filter((t) => t !== teamA && t !== teamB);
    setTeamA(stayingTeam);
    setTeamB(waitingTeams[0]!);
    setLongerOnPitch(stayingTeam);

    setCoinModalOpen(false);
    setIsRunning(false);
    setSecondsLeft(minutes * 60);
  };

  const handleFlipCoin = () => {
    setIsFlipping(true);
    setCoinWinner(null);
    setTimeout(() => {
      const picked = Math.random() < 0.5 ? teamA : teamB;
      setCoinWinner(picked);
      setIsFlipping(false);
    }, 900);
  };

  const calculateStats = () => {
    const stats = activeTeams.map((team) => {
      let wins = 0;
      let draws = 0;
      let losses = 0;
      let currentStreak = 0;
      let maxStreak = 0;

      history.forEach((match) => {
        const played = match.teamA === team || match.teamB === team;
        if (!played) return;

        if (match.winner === team) {
          wins++;
          currentStreak++;
          if (currentStreak > maxStreak) maxStreak = currentStreak;
        } else if (match.winner === "DRAW") {
          draws++;
          currentStreak = 0;
        } else {
          losses++;
          currentStreak = 0;
        }
      });

      return { team, wins, draws, losses, maxStreak };
    });

    return stats.sort((a, b) => b.wins - a.wins || b.maxStreak - a.maxStreak);
  };

  const stats = calculateStats();
  const topWinsTeam = stats[0];
  const topStreakTeam = [...stats].sort((a, b) => b.maxStreak - a.maxStreak)[0];

  const handleShareToWall = async () => {
    if (history.length === 0 || action.isPending) return;

    const lines = [
      `📊 نتایج مسابقات امروز (${history.length} بازی):`,
      `🏆 بیشترین برد: ${topWinsTeam?.team} (${topWinsTeam?.wins} برد)`,
      `🔥 بیشترین برد متوالی: ${topStreakTeam?.team} (${topStreakTeam?.maxStreak} برد پشت سر هم)`,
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

  const handleResetAll = () => {
    handleStopWhistle();
    localStorage.removeItem(STORAGE_KEY);
    setHistory([]);
    setActiveTeams([]);
    setIsRunning(false);
    setSecondsLeft(minutes * 60);
    setSharedSuccess(false);
    setStep("setup");
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const currentMatchIndex = history.length;
  const currentMatchLabel =
    currentMatchIndex < GAME_NAMES.length
      ? GAME_NAMES[currentMatchIndex]
      : `بازی ${currentMatchIndex + 1}`;

  // ==========================================
  // صفحه ۱: تنظیمات شروع روز
  // ==========================================
  if (step === "setup") {
    const validCount = Array.from(
      new Set(teamInputs.map((t) => t.trim()).filter((t) => t.length > 0))
    ).length;

    return (
      <div className="max-w-md mx-auto flex flex-col gap-5 py-4 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold">تنظیمات روز مسابقه</h1>
          <p className="text-sm text-muted-foreground mt-1">
            زمان هر بازی و نام ۲ تا ۴ تیم را مشخص کنید
          </p>
        </div>

        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="text-sm font-bold text-center">مدت زمان هر بازی (دقیقه)</div>
          <div className="flex items-center justify-center gap-4">
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              onClick={() => setMinutes((m) => Math.max(1, m - 1))}
            >
              <Minus className="w-5 h-5" />
            </Button>
            <div className="text-4xl font-black text-primary w-20 text-center">{minutes}</div>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              onClick={() => setMinutes((m) => Math.min(45, m + 1))}
            >
              <Plus className="w-5 h-5" />
            </Button>
          </div>

          <div className="flex justify-center gap-2 pt-1">
            {[5, 7, 8, 10].map((preset) => (
              <Button
                key={preset}
                size="sm"
                variant={minutes === preset ? "default" : "secondary"}
                onClick={() => setMinutes(preset)}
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

        <Button
          size="lg"
          className="h-14 text-lg font-bold rounded-2xl"
          disabled={validCount < 2}
          onClick={handleStartDay}
        >
          شروع مسابقات ({validCount} تیم)
        </Button>
      </div>
    );
  }

  // ==========================================
  // صفحه ۳: نتایج پایان روز
  // ==========================================
  if (step === "summary") {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-5 py-4 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold">نتایج نهایی امروز</h1>
          <p className="text-sm text-muted-foreground">
            مجموع بازی‌های انجام شده: {history.length} بازی
          </p>
        </div>

        {history.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-center">
              <Trophy className="w-7 h-7 text-amber-500 mx-auto mb-1" />
              <div className="text-xs text-muted-foreground">بیشترین برد</div>
              <div className="text-lg font-black mt-0.5">{topWinsTeam?.team}</div>
              <div className="text-xs font-bold text-amber-600 mt-1">
                {topWinsTeam?.wins} پیروزی
              </div>
            </div>

            <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-4 text-center">
              <Flame className="w-7 h-7 text-orange-500 mx-auto mb-1" />
              <div className="text-xs text-muted-foreground">بیشترین برد متوالی</div>
              <div className="text-lg font-black mt-0.5">{topStreakTeam?.team}</div>
              <div className="text-xs font-bold text-orange-600 mt-1">
                {topStreakTeam?.maxStreak} برد پشت سر هم
              </div>
            </div>
          </div>
        )}

        <div className="bg-card border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-sm text-right">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="p-3">تیم</th>
                <th className="p-3 text-center">برد</th>
                <th className="p-3 text-center">مساوی</th>
                <th className="p-3 text-center">باخت</th>
                <th className="p-3 text-center">متوالی</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stats.map((row) => (
                <tr key={row.team}>
                  <td className="p-3 font-bold">{row.team}</td>
                  <td className="p-3 text-center font-black text-primary">{row.wins}</td>
                  <td className="p-3 text-center">{row.draws}</td>
                  <td className="p-3 text-center">{row.losses}</td>
                  <td className="p-3 text-center font-bold text-orange-500">{row.maxStreak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {history.length > 0 && (
          <Button
            size="lg"
            className="h-13 font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={action.isPending || sharedSuccess}
            onClick={handleShareToWall}
          >
            {sharedSuccess ? (
              <>
                <Check className="w-5 h-5" />
                نتایج در رختکن تیم برای همه ارسال شد!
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
            className="h-12 font-bold"
            onClick={() => setStep("match")}
          >
            بازگشت به ادامه بازی‌ها
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 text-destructive hover:text-destructive gap-2"
            onClick={handleResetAll}
          >
            <RefreshCw className="w-4 h-4" />
            پایان کامل و شروع روز جدید
          </Button>
        </div>
      </div>
    );
  }

  // ==========================================
  // صفحه ۲: زمین مسابقه
  // ==========================================
  return (
    <div className="max-w-md mx-auto flex flex-col items-center gap-4 py-3 px-4 select-none relative">
      <div className="flex items-center justify-between w-full">
        <Button variant="ghost" size="sm" onClick={() => setStep("setup")} className="gap-1">
          <Settings className="w-4 h-4" />
          تنظیمات
        </Button>

        <span className="text-xs bg-primary/10 text-primary font-bold px-3 py-1 rounded-full">
          {currentMatchLabel} ({minutes} دقیقه)
        </span>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setStep("summary")}
          className="gap-1 font-bold"
        >
          <Trophy className="w-4 h-4 text-amber-500" />
          جدول ({history.length})
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 w-full bg-card border rounded-2xl p-3 shadow-sm">
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">تیم اول در زمین</label>
          <select
            value={teamA}
            onChange={(e) => setTeamA(e.target.value)}
            className="w-full h-10 px-2 rounded-lg border bg-background font-bold text-sm"
          >
            {activeTeams.map((t) => (
              <option key={t} value={t} disabled={t === teamB}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">تیم دوم در زمین</label>
          <select
            value={teamB}
            onChange={(e) => setTeamB(e.target.value)}
            className="w-full h-10 px-2 rounded-lg border bg-background font-bold text-sm"
          >
            {activeTeams.map((t) => (
              <option key={t} value={t} disabled={t === teamA}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={`w-52 h-52 rounded-full border-8 flex flex-col items-center justify-center shadow-md transition-colors ${
          secondsLeft === 0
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
          {secondsLeft === 0 ? "سوت پایان!" : isRunning ? "در حال بازی..." : "آماده شروع"}
        </span>
      </div>

      {isWhistling && (
        <Button
          size="lg"
          variant="destructive"
          className="w-full h-13 text-base font-black gap-2 animate-bounce"
          onClick={handleStopWhistle}
        >
          <Volume2 className="w-5 h-5" />
          قطع صدای سوت
        </Button>
      )}

      <div className="flex items-center gap-2 w-full">
        <Button
          size="lg"
          className="flex-1 h-12 text-base font-bold gap-2"
          variant={isRunning ? "secondary" : "default"}
          onClick={() => {
            handleStopWhistle();
            if (secondsLeft === 0) setSecondsLeft(minutes * 60);
            setIsRunning(!isRunning);
          }}
        >
          {isRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
          {isRunning ? "توقف" : "شروع"}
        </Button>

        <Button
          size="lg"
          variant="outline"
          className="h-12 px-4"
          onClick={() => {
            handleStopWhistle();
            setIsRunning(false);
            setSecondsLeft(minutes * 60);
          }}
          title="ریست زمان"
        >
          <RotateCcw className="w-5 h-5" />
        </Button>

        <Button
          size="lg"
          variant="outline"
          className="h-12 px-4"
          onClick={() => playWhistle(false)}
          title="تست سوت"
        >
          <Volume2 className="w-5 h-5" />
        </Button>
      </div>

      <div className="w-full bg-muted/40 border rounded-2xl p-3 space-y-2">
        <div className="text-xs font-bold text-center text-muted-foreground flex items-center justify-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" />
          ثبت نتیجه {currentMatchLabel} و رفتن به بازی بعد:
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="outline"
            className="h-11 font-bold text-xs px-1 truncate hover:bg-primary hover:text-primary-foreground"
            onClick={() => handleRecordResult(teamA)}
          >
            برد {teamA}
          </Button>
          <Button
            variant="outline"
            className="h-11 font-bold text-xs px-1"
            onClick={() => handleRecordResult("DRAW")}
          >
            مساوی
          </Button>
          <Button
            variant="outline"
            className="h-11 font-bold text-xs px-1 truncate hover:bg-primary hover:text-primary-foreground"
            onClick={() => handleRecordResult(teamB)}
          >
            برد {teamB}
          </Button>
        </div>
      </div>

      {history.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setStep("summary")}
        >
          پایان روز و اشتراک‌گذاری نتایج ←
        </Button>
      )}

      {coinModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-card border rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl text-center">
            <h2 className="text-lg font-extrabold">بازی مساوی شد! (۴ تیمه)</h2>
            <p className="text-xs text-muted-foreground">
              کدام تیم در زمین بماند؟ با سکه قرعه‌کشی کنید یا دستی انتخاب کنید:
            </p>

            <Button
              size="lg"
              className="w-full h-12 font-bold gap-2 bg-amber-500 hover:bg-amber-600 text-black"
              disabled={isFlipping}
              onClick={handleFlipCoin}
            >
              <Coins className={`w-5 h-5 ${isFlipping ? "animate-spin" : ""}`} />
              {isFlipping ? "در حال پرتاب سکه..." : "پرتاب سکه (شیر یا خط)"}
            </Button>

            {coinWinner && (
              <div className="bg-primary/10 border border-primary/30 rounded-xl p-3 space-y-2">
                <div className="text-xs text-muted-foreground">نتیجه سکه:</div>
                <div className="text-lg font-black text-primary">{coinWinner} در زمین می‌ماند!</div>
                <Button
                  size="sm"
                  className="w-full font-bold"
                  onClick={() => handleConfirmFourTeamDraw(coinWinner)}
                >
                  تایید و شروع بازی بعد
                </Button>
              </div>
            )}

            <div className="border-t pt-3 space-y-2">
              <div className="text-[11px] text-muted-foreground">یا انتخاب دستی تیم ماندگار:</div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => handleConfirmFourTeamDraw(teamA)}>
                  {teamA} بماند
                </Button>
                <Button variant="outline" onClick={() => handleConfirmFourTeamDraw(teamB)}>
                  {teamB} بماند
                </Button>
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              className="w-full text-muted-foreground"
              onClick={() => setCoinModalOpen(false)}
            >
              انصراف
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

