import { describe, it, expect } from "vitest";
import {
  pinSchema,
  normalizePhone,
  initialMembership,
  canAccess,
  canEditBudget,
  canCompleteTask,
  roster,
  balanceOf,
  type Match,
} from "@/lib/team/rules";
describe("Footballfans membership rules", () => {
  it("accepts exactly four PIN digits", () => {
    expect(pinSchema.safeParse("۱۲۳۴").success).toBe(true);
    expect(pinSchema.safeParse("123").success).toBe(false);
    expect(pinSchema.safeParse("12345").success).toBe(false);
  });
  it("normalizes a WhatsApp number as a unique international identifier", () => {
    // Germany is the default example; any country code is accepted.
    expect(normalizePhone("+49 151 23456789")).toBe("4915123456789");
    expect(normalizePhone("0049 151 23456789")).toBe("4915123456789");
    expect(normalizePhone("0151 23456789")).toBe("4915123456789");
    expect(normalizePhone("+49 (0)151 23456789")).toBe("4915123456789");
    expect(normalizePhone("۰۱۵۱ ۲۳۴۵۶۷۸۹")).toBe("4915123456789");
    expect(normalizePhone("+43 664 1234567")).toBe("436641234567");
    // Already-stored international numbers stay unchanged (existing accounts).
    expect(normalizePhone("4915123456789")).toBe("4915123456789");
  });
  it("approves the first registered account as admin", () => {
    expect(initialMembership(true)).toEqual({ role: "admin", status: "approved" });
  });
  it("makes subsequent registrations pending members", () => {
    expect(initialMembership(false)).toEqual({ role: "member", status: "pending" });
  });
  it("only grants app access to approved accounts", () => {
    expect(canAccess({ status: "approved" })).toBe(true);
    for (const status of ["pending", "inactive", "rejected"])
      expect(canAccess({ status })).toBe(false);
    expect(canAccess(null)).toBe(false);
  });
  it("only approved admins may edit budget entries", () => {
    expect(canEditBudget({ role: "admin", status: "approved" })).toBe(true);
    expect(canEditBudget({ role: "member", status: "approved" })).toBe(false);
    expect(canEditBudget({ role: "admin", status: "inactive" })).toBe(false);
  });
  it("only assigned members can complete their own task", () => {
    expect(canCompleteTask({ id: "one", status: "approved" }, "one")).toBe(true);
    expect(canCompleteTask({ id: "two", status: "approved" }, "one")).toBe(false);
  });
  it("places excess participants on the waitlist with 10 places", () => {
    const match: Match = {
      id: "match",
      title: "Weekly",
      starts_at: "2027-01-01",
      location: "Hall",
      max_players: 10,
      cost: 100000,
      attendance: Array.from({ length: 12 }, (_, i) => ({
        user_id: `u${i}`,
        response: "in",
        created_at: `2026-12-01T10:${String(i).padStart(2, "0")}:00Z`,
      })),
    };
    const result = roster(match);
    expect(result.players).toHaveLength(10);
    expect(result.waitlist.map((a) => a.user_id)).toEqual(["u10", "u11"]);
    expect(result.remaining).toBe(0);
  });
  it("promotes the next waitlisted member when a spot opens", () => {
    const match: Match = {
      id: "m",
      title: "Weekly",
      starts_at: "2027-01-01",
      location: "Hall",
      max_players: 2,
      cost: 100000,
      attendance: [
        { user_id: "one", response: "out", created_at: "1" },
        { user_id: "two", response: "in", created_at: "2" },
        { user_id: "three", response: "in", created_at: "3" },
      ],
    };
    expect(roster(match).players.map((p) => p.user_id)).toEqual(["two", "three"]);
    expect(roster(match).waitlist).toHaveLength(0);
  });
  it("subtracts expenses from income for the team balance", () => {
    expect(
      balanceOf([
        { kind: "income", amount: 200000 },
        { kind: "expense", amount: 75000 },
      ]),
    ).toBe(125000);
  });
});
