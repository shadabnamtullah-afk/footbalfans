import { z } from "zod";
export const goalSchema = z.object({ userId: z.string().uuid(), team: z.string() });
export type Goal = z.infer<typeof goalSchema>;
/** A finished game. `testMode` is the mode in effect when the result was
 * recorded — old records predate the flag and count as real games. */
/** Who performed a timer action. Always stamped server-side from the
 * authenticated member — never taken from client input. `id` keeps
 * members with the same name apart; `name` is display-only. */
export type TimerActor = { id: string; name: string };
/** The last important action on this timer, for the last-action bar
 * (step 4). `clockMs` is the game-clock remaining when it happened. */
export type TimerLastAction = {
  actorId: string;
  actorName: string;
  kind:
    | "configure" | "start" | "pause" | "resetClock" | "restart"
    | "testMode" | "goalCounter" | "score" | "addTime" | "goal"
    | "result" | "undo" | "newDay" | "selectWinner";
  at: number;
  clockMs: number;
  /** Team the action was about (goal team / result winner), if any. */
  team?: string;
  delta?: 1 | -1;
  minutes?: 1 | 2;
  on?: boolean;
};
export type GameRecord = {
  n: number;
  teamA: string;
  teamB: string;
  winner: string;
  goals: Goal[];
  testMode?: boolean;
  /** Admin who saved this result (step 4). Old records have none. */
  recordedBy?: TimerActor;
  /** Team score at save time when the goal counter was on. */
  scoreA?: number;
  scoreB?: number;
};
/** The one reversible action the «برگردان» (undo) button can take back:
 * a goal +/− or an extra-time addition. A saved result/rotation is
 * never undoable. */
export type TimerUndoAction =
  | { kind: "score"; side: "A" | "B"; delta: 1 | -1 }
  | { kind: "addTime"; minutes: 1 | 2 }
  // Declaring a winner/draw stops the clock; undo restores the
  // previous selection and resumes if the clock was running.
  | { kind: "selectWinner"; prevWinner: string | null; wasRunning: boolean };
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
  /** Shared goal counter (step 2): switch + team scores live in the
   * server state, so every admin and player sees the same numbers.
   * Separate from `goals` (old goal-scorer records). */
  goalCounter: boolean;
  scoreA: number;
  scoreB: number;
  /** Extra time added to THIS game only (+1/+2 buttons, step 3).
   * Reset with the next game; never changes `minutes`. */
  extraMs: number;
  /** Last reversible action (goal or extra time), or null. */
  lastUndo: TimerUndoAction | null;
  /** Last important action + who did it (step 4), or null. */
  lastAction: TimerLastAction | null;
  /** Declared outcome (team name or DRAW) shared by all admins.
   * Selecting it stops the clock server-side; pressing Play resumes
   * the game and clears it. Null = nothing declared yet. */
  selectedWinner: string | null;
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
  z.object({ op: z.literal("goalCounter"), on: z.boolean() }),
  z.object({
    op: z.literal("score"),
    side: z.enum(["A", "B"]),
    delta: z.union([z.literal(1), z.literal(-1)]),
  }),
  z.object({
    op: z.literal("result"),
    winner: z.string(),
    stays: z.string().optional(),
    // Goal counter off: the admin may end a started game early (e.g. a
    // team reached 2 goals mid-game) after confirming in the UI.
    earlyWin: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("addTime"),
    minutes: z.union([z.literal(1), z.literal(2)]),
  }),
  // Declare winner/draw ("" clears the declaration). Stops the clock.
  z.object({ op: z.literal("selectWinner"), winner: z.string() }),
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
    goalCounter: false,
    scoreA: 0,
    scoreB: 0,
    extraMs: 0,
    lastUndo: null,
    lastAction: null,
    selectedWinner: null,
    undo: [],
  };
}
/**
 * Normalise a stored timer state (old/corrupt rows may miss fields or hold
 * non-arrays). Used both when reading timers and before applying an op, so a
 * bad row can never crash the timer page or the leaderboard.
 */
/** Cap for accumulated extra time in one game. */
export const MAX_EXTRA_MS = 10 * 60_000;
export function normalizeTimerState(raw: unknown): TimerState {
  const base = emptyTimer();
  const s = (raw ?? {}) as Partial<TimerState>;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const score = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(2, Math.trunc(v))) : 0;
  const extra = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(0, Math.min(MAX_EXTRA_MS, Math.trunc(v)))
      : 0;
  const undoAction = (v: unknown): TimerUndoAction | null => {
    const u = (v ?? {}) as Partial<TimerUndoAction>;
    if (u.kind === "score" && (u.side === "A" || u.side === "B") && (u.delta === 1 || u.delta === -1))
      return { kind: "score", side: u.side, delta: u.delta };
    if (u.kind === "addTime" && (u.minutes === 1 || u.minutes === 2))
      return { kind: "addTime", minutes: u.minutes };
    const sel = u as { kind?: string; prevWinner?: unknown; wasRunning?: unknown };
    if (
      sel.kind === "selectWinner" &&
      (sel.prevWinner === null || typeof sel.prevWinner === "string") &&
      typeof sel.wasRunning === "boolean"
    )
      return {
        kind: "selectWinner",
        prevWinner: sel.prevWinner as string | null,
        wasRunning: sel.wasRunning,
      };
    return null;
  };
  const actor = (v: unknown): TimerActor | undefined => {
    const a = (v ?? {}) as Partial<TimerActor>;
    return typeof a.id === "string" && a.id && typeof a.name === "string" && a.name
      ? { id: a.id, name: a.name }
      : undefined;
  };
  const lastAction = (v: unknown): TimerLastAction | null => {
    const a = (v ?? {}) as Partial<TimerLastAction>;
    const kinds = ["configure","start","pause","resetClock","restart","testMode","goalCounter","score","addTime","goal","result","undo","newDay","selectWinner"];
    if (typeof a.actorId !== "string" || !a.actorId) return null;
    if (typeof a.actorName !== "string" || !a.actorName) return null;
    if (!kinds.includes(a.kind as string)) return null;
    if (typeof a.at !== "number" || !Number.isFinite(a.at)) return null;
    return {
      actorId: a.actorId,
      actorName: a.actorName,
      kind: a.kind as TimerLastAction["kind"],
      at: a.at,
      clockMs:
        typeof a.clockMs === "number" && Number.isFinite(a.clockMs)
          ? Math.max(0, Math.trunc(a.clockMs))
          : 0,
      ...(typeof a.team === "string" && a.team ? { team: a.team } : {}),
      ...(a.delta === 1 || a.delta === -1 ? { delta: a.delta } : {}),
      ...(a.minutes === 1 || a.minutes === 2 ? { minutes: a.minutes } : {}),
      ...(typeof a.on === "boolean" ? { on: a.on } : {}),
    };
  };
  const { undo: _baseUndo, ...baseCore } = base;
  const coreFields = (c: Partial<TimerCore>): TimerCore => ({
    ...baseCore,
    ...(c as object),
    testMode: typeof c.testMode === "boolean" ? c.testMode : base.testMode,
    teams: arr<string>(c.teams),
    queue: arr<string>(c.queue),
    history: arr<GameRecord>(c.history).map((g) => {
      const recordedBy = actor(g?.recordedBy);
      const { recordedBy: _old, ...rest } = (g ?? {}) as GameRecord;
      return recordedBy ? { ...rest, recordedBy } : rest;
    }),
    goals: arr<Goal>(c.goals),
    goalCounter: typeof c.goalCounter === "boolean" ? c.goalCounter : base.goalCounter,
    scoreA: score(c.scoreA),
    scoreB: score(c.scoreB),
    extraMs: extra(c.extraMs),
    lastUndo: undoAction(c.lastUndo),
    lastAction: lastAction(c.lastAction),
    // Only a real declared outcome survives: DRAW or a team on the pitch.
    selectedWinner:
      c.selectedWinner === DRAW || c.selectedWinner === c.teamA || c.selectedWinner === c.teamB
        ? (c.selectedWinner as string)
        : null,
  });
  return {
    ...coreFields(s),
    // The old snapshot stack could undo a saved result/rotation; step 3
    // replaces it with the single lastUndo action, so old snapshots are
    // dropped instead of restored.
    undo: [],
  };
}
export function remainingAt(s: TimerCore, now: number) {
  if (s.running && s.endsAt) return Math.max(0, s.endsAt - now);
  return Math.max(0, s.remainingMs);
}
/** Full length of the current game including added extra time. */
export function totalDurationMs(s: Pick<TimerCore, "minutes" | "extraMs">) {
  return s.minutes * 60_000 + Math.max(0, s.extraMs ?? 0);
}
export type RingPhase = "green" | "amber" | "red";
/** Progress-ring fill + colour phase: green, amber in the last
 * minute, red in the last 10 seconds and at a 2-goal finish. */
export function timerRing(remainingMs: number, totalMs: number, twoGoalEnd: boolean) {
  const ratio = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  const phase: RingPhase =
    twoGoalEnd || remainingMs <= 10_000 ? "red" : remainingMs <= 60_000 ? "amber" : "green";
  return { ratio, phase };
}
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
export function applyOp(
  prev: TimerState,
  op: TimerOp,
  now: number,
  actor?: TimerActor,
): TimerState {
  const s: TimerState = structuredClone(prev);
  // Stamp who did this (step 4). The actor comes from the server
  // session, never from the op payload, so a client cannot fake a
  // name. No-op actions (start while running, undo with nothing to
  // undo) return before stamping.
  const stamp = (
    next: TimerState,
    kind: TimerLastAction["kind"],
    extra: Partial<TimerLastAction> = {},
  ): TimerState =>
    actor && actor.id && actor.name
      ? {
          ...next,
          lastAction: {
            actorId: actor.id,
            actorName: actor.name,
            kind,
            at: now,
            clockMs: remainingAt(s, now),
            ...extra,
          },
        }
      : next;
  switch (op.op) {
    case "configure": {
      const teams = Array.from(new Set(op.teams));
      if (teams.length < 2) throw new Error("teams");
      return stamp(
        {
          ...emptyTimer(),
          testMode: s.testMode,
          goalCounter: s.goalCounter,
          minutes: op.minutes,
          teams,
          teamA: teams[0]!,
          teamB: teams[1]!,
          queue: teams.slice(2),
          longer: teams[0]!,
          remainingMs: op.minutes * 60_000,
          undo: [],
        },
        "configure",
        { clockMs: op.minutes * 60_000 },
      );
    }
    case "start":
      if (s.running || !s.teams.length) return s;
      // A 2-goal finish stays stopped until the score is corrected
      // below 2 (or the result is saved) — no resuming past the end.
      if (s.goalCounter && (s.scoreA >= 2 || s.scoreB >= 2)) return s;
      // Pressing Play after declaring an outcome means "mistake, game
      // continues": resume the clock and clear the declaration.
      return stamp(
        {
          ...s,
          running: true,
          endsAt: now + remainingAt(s, now),
          selectedWinner: null,
          lastUndo: s.lastUndo?.kind === "selectWinner" ? null : s.lastUndo,
        },
        "start",
      );
    case "pause":
      if (!s.running) return s;
      return stamp(
        { ...s, running: false, remainingMs: remainingAt(s, now), endsAt: null },
        "pause",
      );
    case "resetClock":
      return stamp(
        {
          ...s,
          running: false,
          endsAt: null,
          remainingMs: s.minutes * 60_000,
          scoreA: 0,
          scoreB: 0,
          extraMs: 0,
          lastUndo: null,
          selectedWinner: null,
        },
        "resetClock",
      );
    case "restart":
      // One-tap restart at 00:00: full duration and running immediately.
      // The previous game's goals must not carry into the new game.
      return stamp(
        {
          ...s,
          running: true,
          endsAt: now + s.minutes * 60_000,
          remainingMs: s.minutes * 60_000,
          goals: [],
          scoreA: 0,
          scoreB: 0,
          extraMs: 0,
          lastUndo: null,
          selectedWinner: null,
        },
        "restart",
      );
    case "testMode":
      return stamp({ ...s, testMode: op.on }, "testMode", { on: op.on });
    case "goalCounter":
      // Switching the counter off clears the score, so switching it
      // back on always starts from 0-0. The clock state is untouched:
      // if it auto-stopped at 2 goals, the admin can resume manually.
      return stamp(
        {
          ...s,
          goalCounter: op.on,
          scoreA: op.on ? s.scoreA : 0,
          scoreB: op.on ? s.scoreB : 0,
          lastUndo: null,
          selectedWinner: null,
        },
        "goalCounter",
        { on: op.on },
      );
    case "score": {
      if (!s.goalCounter) throw new Error("goalCounterOff");
      if (!s.teams.length) throw new Error("teams");
      const remaining = remainingAt(s, now);
      const started =
        s.running || remaining < totalDurationMs(s) || s.scoreA + s.scoreB > 0;
      if (!started) throw new Error("notStarted");
      // Once a team has 2, the game is over: only correcting that
      // score back down is allowed, never a goal for the other team.
      if (op.delta > 0 && (s.scoreA >= 2 || s.scoreB >= 2))
        throw new Error("gameFinished");
      const current = op.side === "A" ? s.scoreA : s.scoreB;
      const nextScore = current + op.delta;
      if (nextScore < 0 || nextScore > 2) throw new Error("scoreBounds");
      const scoreA = op.side === "A" ? nextScore : s.scoreA;
      const scoreB = op.side === "B" ? nextScore : s.scoreB;
      // Reaching 2 goals stops the clock on the server, so every
      // phone stops together. Correcting back below 2 leaves the
      // clock paused; the admin resumes it with Start.
      const twoGoals = scoreA >= 2 || scoreB >= 2;
      return stamp(
        {
          ...s,
          scoreA,
          scoreB,
          running: twoGoals ? false : s.running,
          endsAt: twoGoals ? null : s.endsAt,
          remainingMs: twoGoals ? remaining : s.remainingMs,
          selectedWinner: null,
          lastUndo: { kind: "score", side: op.side, delta: op.delta },
        },
        "score",
        { team: op.side === "A" ? s.teamA : s.teamB, delta: op.delta },
      );
    }
    case "addTime": {
      if (!s.teams.length) throw new Error("teams");
      const remaining = remainingAt(s, now);
      const started =
        s.running || remaining < totalDurationMs(s) || s.scoreA + s.scoreB > 0;
      if (!started) throw new Error("notStarted");
      if (remaining <= 0) throw new Error("gameFinished");
      if (s.goalCounter && (s.scoreA >= 2 || s.scoreB >= 2))
        throw new Error("gameFinished");
      const addMs = op.minutes * 60_000;
      if ((s.extraMs ?? 0) + addMs > MAX_EXTRA_MS) throw new Error("extraTimeCap");
      return stamp(
        {
          ...s,
          extraMs: (s.extraMs ?? 0) + addMs,
          endsAt: s.running && s.endsAt ? s.endsAt + addMs : s.endsAt,
          remainingMs: s.running ? s.remainingMs : remaining + addMs,
          lastUndo: { kind: "addTime", minutes: op.minutes },
        },
        "addTime",
        { minutes: op.minutes },
      );
    }
    case "selectWinner": {
      if (!s.teams.length) throw new Error("teams");
      if (op.winner !== "" && op.winner !== DRAW && op.winner !== s.teamA && op.winner !== s.teamB)
        throw new Error("winner");
      const remaining = remainingAt(s, now);
      const started =
        s.running || remaining < totalDurationMs(s) || s.scoreA + s.scoreB > 0;
      // Declaring an outcome only makes sense once the game has
      // started (or at 00:00, which counts as started). Before that
      // it must not stop or start anything.
      if (!started) throw new Error("notStarted");
      const nextWinner = op.winner === "" ? null : op.winner;
      // Re-selecting the same outcome while already stopped: no-op,
      // no restamp. (If somehow still running, fall through and stop.)
      if (nextWinner === (s.selectedWinner ?? null) && !s.running) return s;
      // THE fix: declaring winner/draw freezes the clock on the
      // server, so it stops on every phone at the same moment.
      // Clearing the declaration keeps the clock stopped; Play
      // resumes the game. Undo restores the previous declaration
      // and resumes if the clock was running.
      return stamp(
        {
          ...s,
          selectedWinner: nextWinner,
          running: false,
          endsAt: null,
          remainingMs: remaining,
          lastUndo: {
            kind: "selectWinner",
            prevWinner: s.selectedWinner ?? null,
            wasRunning: s.running,
          },
        },
        "selectWinner",
        { team: op.winner, clockMs: remaining },
      );
    }
    case "goal":
      if (op.goal.team !== s.teamA && op.goal.team !== s.teamB) throw new Error("team");
      return stamp({ ...s, goals: [...s.goals, op.goal], lastUndo: null }, "goal", {
        team: op.goal.team,
      });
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
      const started = s.running || remaining < totalDurationMs(s);
      if (s.goalCounter) {
        // With the counter on, a mid-game result exists only at
        // 2 goals and the winner must be that team — the counter,
        // not an early-win confirmation, decides. At 00:00 the
        // score preselects the winner/draw in the UI, but the admin
        // may still adjust the selection before saving.
        const twoGoalWinner =
          s.scoreA >= 2 ? s.teamA : s.scoreB >= 2 ? s.teamB : null;
        if (remaining > 0 && op.winner !== twoGoalWinner)
          throw new Error("notFinished");
      } else if (remaining > 0 && !(op.earlyWin && started)) {
        throw new Error("notFinished");
      }
      // A declared outcome is shared state: a save must match it, so a
      // second admin with a stale screen cannot save a different result.
      if (s.selectedWinner && op.winner !== s.selectedWinner)
        throw new Error("selectionMismatch");
      const record: GameRecord = {
        n: s.history.length + 1,
        teamA: s.teamA,
        teamB: s.teamB,
        winner: op.winner,
        goals: s.goals,
        // Snapshot the mode at record time: switching test mode off before
        // saving must not turn test goals into real stats.
        testMode: s.testMode,
        ...(s.goalCounter ? { scoreA: s.scoreA, scoreB: s.scoreB } : {}),
        ...(actor && actor.id && actor.name
          ? { recordedBy: { id: actor.id, name: actor.name } }
          : {}),
      };
      return stamp(
        {
          ...s,
          ...rotate(s, op.winner, op.stays),
          history: [...s.history, record],
          goals: [],
          scoreA: 0,
          scoreB: 0,
          extraMs: 0,
          lastUndo: null,
          selectedWinner: null,
          running: false,
          endsAt: null,
          remainingMs: s.minutes * 60_000,
          undo: [],
        },
        "result",
        { team: op.winner },
      );
    }
    case "undo": {
      // Only the last goal / extra-time action can be taken back —
      // never a saved result or rotation (those clear lastUndo).
      const last = s.lastUndo;
      if (!last) return s;
      if (last.kind === "score") {
        const delta = last.delta === 1 ? -1 : 1;
        const current = last.side === "A" ? s.scoreA : s.scoreB;
        const nextScore = current + delta;
        if (nextScore < 0 || nextScore > 2) return { ...s, lastUndo: null };
        const scoreA = last.side === "A" ? nextScore : s.scoreA;
        const scoreB = last.side === "B" ? nextScore : s.scoreB;
        const twoGoals = scoreA >= 2 || scoreB >= 2;
        return stamp(
          {
            ...s,
            scoreA,
            scoreB,
            running: twoGoals ? false : s.running,
            endsAt: twoGoals ? null : s.endsAt,
            remainingMs: twoGoals ? remainingAt(s, now) : s.remainingMs,
            lastUndo: null,
          },
          "undo",
          { team: last.side === "A" ? s.teamA : s.teamB },
        );
      }
      if (last.kind === "selectWinner") {
        const remaining = remainingAt(s, now);
        // Restore the previous declaration; resume only if declaring
        // had stopped a running clock and time is left.
        const resume = last.wasRunning && remaining > 0 &&
          !(s.goalCounter && (s.scoreA >= 2 || s.scoreB >= 2));
        return stamp(
          {
            ...s,
            selectedWinner: last.prevWinner,
            running: resume,
            endsAt: resume ? now + remaining : null,
            remainingMs: remaining,
            lastUndo: null,
          },
          "undo",
          { team: last.prevWinner ?? "" },
        );
      }
      const addMs = last.minutes * 60_000;
      const remaining = Math.max(0, remainingAt(s, now) - addMs);
      return stamp(
        {
          ...s,
          extraMs: Math.max(0, (s.extraMs ?? 0) - addMs),
          endsAt: s.running ? now + remaining : s.endsAt,
          remainingMs: remaining,
          lastUndo: null,
        },
        "undo",
        { minutes: last.minutes },
      );
    }
    case "newDay":
      return stamp(
        { ...emptyTimer(), minutes: s.minutes, remainingMs: s.minutes * 60_000 },
        "newDay",
        { clockMs: s.minutes * 60_000 },
      );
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
