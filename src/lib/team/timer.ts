import { z } from "zod";
export const goalSchema = z.object({ userId: z.string().uuid(), team: z.string() });
export type Goal = z.infer<typeof goalSchema>;
/** A finished game. `testMode` is the mode in effect when the result was
 * recorded — old records predate the flag and count as real games. */
export type GameRecord = { n: number; teamA: string; teamB: string; winner: string; goals: Goal[]; testMode?: boolean };
export type TimerCore = {
  /** Test mode: goals/wins in this timer never count for leaderboard or Futsal Pass. */
  testMode: boolean;
  minutes: number;
  teams: string[];
  teamA: string;
  teamB: string;
  queue: string[];
  longer: string;
  running: boolean;
  endsAt: number | null;
  remainingMs: number;
  history: GameRecord[];
  goals: Goal[];
};
export type TimerState = TimerCore & { undo: TimerCore[] };
export const DRAW = "DRAW";
export const timerOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("configure"),
    minutes: z.number().int().min(1).max(60),
    teams: z.array(z.string().trim().min(1).max(40)).min(2).max(4),
  }),
  z.object({ op: z.literal("start") }),
  z.object({ op: z.literal("pause") }),
  z.object({ op: z.literal("resetClock") }),
  z.object({ op: z.literal("restart") }),
  z.object({ op: z.literal("testMode"), on: z.boolean() }),
  z.object({
    op: z.literal("result"),
    winner: z.string(),
    stays: z.string().optional(),
    // Goal counter off: the admin may end a started game early (e.g. a
    // team reached 2 goals mid-game) after confirming in the UI.
    earlyWin: z.boolean().optional(),
  }),
  z.object({ op: z.literal("goal"), goal: goalSchema }),
  z.object({ op: z.literal("undo") }),
  z.object({ op: z.literal("newDay") }),
]);
export type TimerOp = z.infer<typeof timerOpSchema>;
export function emptyTimer(): TimerState {
  return {
    minutes: 7,
    teams: [],
    teamA: "",
    teamB: "",
    queue: [],
    longer: "",
    running: false,
    endsAt: null,
    remainingMs: 7 * 60_000,
    testMode: false,
    history: [],
    goals: [],
    undo: [],
  };
}
/**
 * Normalise a stored timer state (old/corrupt rows may miss fields or hold
 * non-arrays). Used both when reading timers and before applying an op, so a
 * bad row can never crash the timer page or the leaderboard.
 */
export function normalizeTimerState(raw: unknown): TimerState {
  const base = emptyTimer();
  const s = (raw ?? {}) as Partial<TimerState>;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    ...base,
    ...(s as object),
    testMode: typeof s.testMode === "boolean" ? s.testMode : base.testMode,
    teams: arr<string>(s.teams),
    queue: arr<string>(s.queue),
    history: arr<GameRecord>(s.history),
    goals: arr<Goal>(s.goals),
    undo: arr<TimerCore>(s.undo),
  };
}
export function remainingAt(s: TimerCore, now: number) {
  if (s.running && s.endsAt) return Math.max(0, s.endsAt - now);
  return Math.max(0, s.remainingMs);
}
const core = ({ undo: _u, ...c }: TimerState): TimerCore => structuredClone(c);
/**
 * Rotation after a finished game — "winner stays on" (برنده می‌ماند).
 *
 * - Win, 3 or 4 teams: the winner STAYS on the pitch in its place; the
 *   loser goes to the BACK of the waiting queue; the team that has waited
 *   LONGEST (front of the queue) comes on against the winner.
 * - Win, 2 teams: same two teams play again (nobody is waiting).
 * - Draw, 3 teams: the team that came onto the pitch LAST stays on; the
 *   other team goes off; the waiting team comes on against the team
 *   that stayed. (`longer` is the team that came on FIRST, so it is the
 *   one that goes off.) This covers a draw with or without goals — the
 *   newly-entered team stays either way.
 * - Draw, 3 teams, FIRST game only: the staying team is NOT auto-picked.
 *   The two teams toss a coin (شیر یا خط) and the admin picks the staying
 *   team; pass it as `stays`. Without `stays` the last-on rule above
 *   applies as a safe fallback.
 * - Draw, 4 teams: BOTH teams leave (to the back of the queue) and the
 *   next TWO waiting teams play. (The coin-toss rule does NOT apply to
 *   4 teams.)
 * - Draw, 2 teams: same two teams play again. 0-0 counts as a draw.
 * - Safety: if the queue is empty (corrupt state), the pairing is kept
 *   instead of producing an undefined team.
 */
export function rotate(s: TimerCore, winner: string, stays?: string): Pick<TimerCore, "teamA" | "teamB" | "queue" | "longer"> {
  const { teamA, teamB } = s;
  const queue = [...s.queue];
  if (s.teams.length <= 2) return { teamA, teamB, queue, longer: s.longer };
  if (queue.length === 0) return { teamA, teamB, queue, longer: s.longer };
  if (winner === DRAW) {
    if (s.teams.length >= 4 && queue.length >= 2) {
      const a = queue.shift()!;
      const b = queue.shift()!;
      queue.push(teamA, teamB);
      return { teamA: a, teamB: b, queue, longer: a };
    }
    // First game, 3 teams, draw: the admin (coin toss) decides who stays.
    const staying =
      s.history.length === 0 && (stays === teamA || stays === teamB)
        ? stays
        : s.longer === teamB
          ? teamA
          : teamB;
    const leaving = staying === teamA ? teamB : teamA;
    const next = queue.shift()!;
    queue.push(leaving);
    return leaving === teamA
      ? { teamA: next, teamB: staying, queue, longer: staying }
      : { teamA: staying, teamB: next, queue, longer: staying };
  }
  const loser = winner === teamA ? teamB : teamA;
  const next = queue.shift()!;
  queue.push(loser);
  return winner === teamA
    ? { teamA, teamB: next, queue, longer: teamA }
    : { teamA: next, teamB, queue, longer: teamB };
}
export function applyOp(prev: TimerState, op: TimerOp, now: number): TimerState {
  const s: TimerState = structuredClone(prev);
  const snapshot = () => [...prev.undo, core(prev)].slice(-20);
  switch (op.op) {
    case "configure": {
      const teams = Array.from(new Set(op.teams));
      if (teams.length < 2) throw new Error("teams");
      return {
        ...emptyTimer(),
        testMode: s.testMode,
        minutes: op.minutes,
        teams,
        teamA: teams[0]!,
        teamB: teams[1]!,
        queue: teams.slice(2),
        longer: teams[0]!,
        remainingMs: op.minutes * 60_000,
        undo: snapshot(),
      };
    }
    case "start":
      if (s.running || !s.teams.length) return s;
      return { ...s, running: true, endsAt: now + remainingAt(s, now) };
    case "pause":
      if (!s.running) return s;
      return { ...s, running: false, remainingMs: remainingAt(s, now), endsAt: null };
    case "resetClock":
      return { ...s, running: false, endsAt: null, remainingMs: s.minutes * 60_000 };
    case "restart":
      // One-tap restart at 00:00: full duration and running immediately.
      // The previous game's goals must not carry into the new game.
      return { ...s, running: true, endsAt: now + s.minutes * 60_000, remainingMs: s.minutes * 60_000, goals: [] };
    case "testMode":
      return { ...s, testMode: op.on };
    case "goal":
      if (op.goal.team !== s.teamA && op.goal.team !== s.teamB) throw new Error("team");
      return { ...s, goals: [...s.goals, op.goal], undo: snapshot() };
    case "result": {
      if (op.winner !== DRAW && op.winner !== s.teamA && op.winner !== s.teamB)
        throw new Error("winner");
      // First-game draw, 3 teams: the admin's coin-toss pick must be one
      // of the two teams on the pitch (if given at all).
      if (op.stays !== undefined && op.stays !== s.teamA && op.stays !== s.teamB)
        throw new Error("stays");
      // A result is recorded at 00:00, or earlier only when the admin
      // explicitly confirms an early finish (earlyWin) for a game that
      // has actually started — never for a game still at full time.
      const remaining = remainingAt(s, now);
      const started = s.running || remaining < s.minutes * 60_000;
      if (remaining > 0 && !(op.earlyWin && started)) throw new Error("notFinished");
      const record: GameRecord = {
        n: s.history.length + 1,
        teamA: s.teamA,
        teamB: s.teamB,
        winner: op.winner,
        goals: s.goals,
        // Snapshot the mode at record time: switching test mode off before
        // saving must not turn test goals into real stats.
        testMode: s.testMode,
      };
      return {
        ...s,
        ...rotate(s, op.winner, op.stays),
        history: [...s.history, record],
        goals: [],
        running: false,
        endsAt: null,
        remainingMs: s.minutes * 60_000,
        undo: snapshot(),
      };
    }
    case "undo": {
      const last = prev.undo[prev.undo.length - 1];
      if (!last) return s;
      // If the snapshot was taken while running and its endsAt is already in
      // the past, restoring 0 would lock the timer at 00:00 — fall back to
      // the snapshot's saved remainingMs instead.
      const remainingMs =
        last.running && last.endsAt
          ? last.endsAt - now > 0
            ? last.endsAt - now
            : last.remainingMs
          : last.remainingMs;
      return { ...structuredClone(last), running: false, endsAt: null, remainingMs, undo: prev.undo.slice(0, -1) };
    }
    case "newDay":
      return { ...emptyTimer(), minutes: s.minutes, remainingMs: s.minutes * 60_000 };
  }
}
export function teamStats(s: Pick<TimerCore, "teams" | "history">) {
  return s.teams
    .map((team) => {
      let wins = 0, draws = 0, losses = 0, streak = 0, maxStreak = 0;
      for (const g of s.history) {
        // Records made in test mode never count, even if test mode was
        // switched off afterwards (the record carries its own flag).
        if (g.testMode) continue;
        if (g.teamA !== team && g.teamB !== team) continue;
        if (g.winner === team) {
          wins++;
          streak++;
          maxStreak = Math.max(maxStreak, streak);
        } else {
          if (g.winner === DRAW) draws++;
          else losses++;
          streak = 0;
        }
      }
      return { team, wins, draws, losses, maxStreak };
    })
    .sort((a, b) => b.wins - a.wins || b.maxStreak - a.maxStreak);
}
export function topScorers(s: Pick<TimerCore, "history" | "goals">) {
  const counts = new Map<string, number>();
  const recorded = s.history.filter((h) => !h.testMode).flatMap((h) => h.goals);
  for (const g of [...recorded, ...s.goals])
    counts.set(g.userId, (counts.get(g.userId) ?? 0) + 1);
  return [...counts.entries()].map(([userId, goals]) => ({ userId, goals })).sort((a, b) => b.goals - a.goals);
}
