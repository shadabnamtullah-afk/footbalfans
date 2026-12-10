import { z } from "zod";
export const goalSchema = z.object({ userId: z.string().uuid(), team: z.string() });
export type Goal = z.infer<typeof goalSchema>;
export type GameRecord = { n: number; teamA: string; teamB: string; winner: string; goals: Goal[] };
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
  z.object({ op: z.literal("result"), winner: z.string() }),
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
export function remainingAt(s: TimerCore, now: number) {
  if (s.running && s.endsAt) return Math.max(0, s.endsAt - now);
  return Math.max(0, s.remainingMs);
}
const core = ({ undo: _u, ...c }: TimerState): TimerCore => structuredClone(c);
/** Rotation after a finished game; 4-team draw sends both teams out. */
export function rotate(s: TimerCore, winner: string): Pick<TimerCore, "teamA" | "teamB" | "queue" | "longer"> {
  const { teamA, teamB } = s;
  const queue = [...s.queue];
  if (s.teams.length <= 2) return { teamA, teamB, queue, longer: s.longer };
  if (winner === DRAW) {
    if (s.teams.length >= 4 && queue.length >= 2) {
      const a = queue.shift()!;
      const b = queue.shift()!;
      queue.push(teamA, teamB);
      return { teamA: a, teamB: b, queue, longer: a };
    }
    const leaving = s.longer === teamB ? teamB : teamA;
    const staying = leaving === teamA ? teamB : teamA;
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
      return { ...s, running: true, endsAt: now + s.minutes * 60_000, remainingMs: s.minutes * 60_000 };
    case "testMode":
      return { ...s, testMode: op.on };
    case "goal":
      if (op.goal.team !== s.teamA && op.goal.team !== s.teamB) throw new Error("team");
      return { ...s, goals: [...s.goals, op.goal], undo: snapshot() };
    case "result": {
      if (op.winner !== DRAW && op.winner !== s.teamA && op.winner !== s.teamB)
        throw new Error("winner");
      const record: GameRecord = {
        n: s.history.length + 1,
        teamA: s.teamA,
        teamB: s.teamB,
        winner: op.winner,
        goals: s.goals,
      };
      return {
        ...s,
        ...rotate(s, op.winner),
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
      return { ...structuredClone(last), running: false, endsAt: null, remainingMs: last.running && last.endsAt ? Math.max(0, last.endsAt - now) : last.remainingMs, undo: prev.undo.slice(0, -1) };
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
  for (const g of [...s.history.flatMap((h) => h.goals), ...s.goals])
    counts.set(g.userId, (counts.get(g.userId) ?? 0) + 1);
  return [...counts.entries()].map(([userId, goals]) => ({ userId, goals })).sort((a, b) => b.goals - a.goals);
}
