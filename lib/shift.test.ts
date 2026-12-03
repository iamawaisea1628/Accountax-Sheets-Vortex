import { describe, expect, it } from "vitest";
import { currentShift, isPastShift, pkNow, shiftForHour, shiftRank } from "./shift";

// Pakistan is UTC+5 with no daylight saving, so 07:33 UTC is 12:33 PM in Karachi.
const at = (utc: string) => new Date(utc);
const SHIFTS = ["Morning", "Evening", "Night"];

describe("pkNow", () => {
  it("reads the date and hour in Pakistan time", () => {
    expect(pkNow(at("2026-12-03T07:33:00Z"))).toEqual({ date: "2026-12-03", hour: 12 });
  });
  it("rolls over to the next day after Pakistan midnight", () => {
    expect(pkNow(at("2026-12-03T19:30:00Z"))).toEqual({ date: "2026-12-04", hour: 0 });
  });
});

describe("shiftForHour", () => {
  it.each([[0, "Morning"], [7, "Morning"], [8, "Evening"], [15, "Evening"], [16, "Night"], [23, "Night"]])(
    "%i:00 is %s", (h, s) => expect(shiftForHour(h)).toBe(s));
});

describe("currentShift", () => {
  it("is Evening at 12:33 PM Pakistan time", () => {
    expect(currentShift(SHIFTS, at("2026-12-03T07:33:00Z"))).toBe("Evening");
  });
  it("matches the app's spelling regardless of case", () => {
    expect(currentShift(["MORNING", "EVENING", "NIGHT"], at("2026-12-03T12:00:00Z"))).toBe("NIGHT");
  });
  it("falls back to the first shift when names don't match", () => {
    expect(currentShift(["A", "B"], at("2026-12-03T07:33:00Z"))).toBe("A");
  });
});

describe("isPastShift", () => {
  const noon = at("2026-12-03T07:33:00Z"); // 3 Dec, Evening
  it("is true for an earlier date", () => expect(isPastShift("2026-12-02", "Night", noon)).toBe(true));
  it("is true for an earlier shift today", () => expect(isPastShift("2026-12-03", "Morning", noon)).toBe(true));
  it("is false for the current shift", () => expect(isPastShift("2026-12-03", "Evening", noon)).toBe(false));
  it("is false for a later shift today", () => expect(isPastShift("2026-12-03", "Night", noon)).toBe(false));
  it("is false for a future date", () => expect(isPastShift("2026-12-04", "Morning", noon)).toBe(false));
  it("ignores shift names it does not know", () => expect(isPastShift("2026-12-03", "Special", noon)).toBe(false));
  it("ranks shifts in day order", () => expect(SHIFTS.map(shiftRank)).toEqual([0, 1, 2]));
});
