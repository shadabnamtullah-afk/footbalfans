import { describe, it, expect } from "vitest";
import { applyOp, emptyTimer, DRAW, remainingAt, topScorers, teamStats } from "@/lib/team/timer";
import { berlinLocalToIso, isoToBerlinLocal } from "@/lib/team/rules";
const U = "11111111-1111-4111-8111-111111111111";
const four = () => applyOp(emptyTimer(), { op: "configure", minutes: 7, teams: ["A", "B", "C", "D"] }, 0);
describe("match timer rules", () => {
  it("4-team draw sends both teams out and brings the next two in", () => {
    const s = applyOp(four(), { op: "result", winner: DRAW }, 0);
    expect([s.teamA, s.teamB]).toEqual(["C", "D"]);
    expect(s.queue).toEqual(["A", "B"]);
  });
  it("winner stays and the next waiting team replaces the loser", () => {
    const s = applyOp(four(), { op: "result", winner: "B" }, 0);
    expect([s.teamA, s.teamB]).toEqual(["C", "B"]);
  });
  it("undo reverts the last result, rotation and goals", () => {
    let s = applyOp(four(), { op: "goal", goal: { userId: U, team: "A" } }, 0);
    s = applyOp(s, { op: "result", winner: "A" }, 0);
    expect(topScorers(s)).toEqual([{ userId: U, goals: 1 }]);
    s = applyOp(s, { op: "undo" }, 0);
    expect(s.history).toHaveLength(0);
    expect([s.teamA, s.teamB]).toEqual(["A", "B"]);
    expect(s.goals).toHaveLength(1);
    s = applyOp(s, { op: "undo" }, 0);
    expect(topScorers(s)).toEqual([]);
  });
  it("counts the time from the end timestamp, so a locked phone stays in sync", () => {
    const s = applyOp(four(), { op: "start" }, 1000);
    expect(remainingAt(s, 1000 + 60_000)).toBe(6 * 60_000);
  });
  it("tracks the longest win streak", () => {
    let s = four();
    s = applyOp(s, { op: "result", winner: "A" }, 0);
    s = applyOp(s, { op: "result", winner: "A" }, 0);
    expect(teamStats(s).find((t) => t.team === "A")?.maxStreak).toBe(2);
  });
});
describe("Berlin time", () => {
  it("round-trips wall time in Berlin across summer and winter", () => {
    expect(berlinLocalToIso("2026-07-01T19:30")).toBe("2026-07-01T17:30:00.000Z");
    expect(berlinLocalToIso("2026-12-01T19:30")).toBe("2026-12-01T18:30:00.000Z");
    expect(isoToBerlinLocal("2026-12-01T18:30:00.000Z")).toBe("2026-12-01T19:30");
  });
});
