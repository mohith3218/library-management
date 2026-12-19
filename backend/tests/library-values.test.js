// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  defaultRules,
  libraryToday,
  overdueDays,
  validDay,
} from "../src/models/library-values.js";

describe("library calendar dates", () => {
  it.each(["2024-02-29", "2026-01-01", "2026-12-31", "2000-02-29"])(
    "accepts the valid date %s",
    (day) => {
      expect(validDay(day)).toBe(true);
    },
  );

  it.each([
    "2025-02-29",
    "1900-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-1-01",
    "2026-01-01T00:00:00Z",
  ])("rejects the invalid date %s", (day) => {
    expect(validDay(day)).toBe(false);
  });

  it.each([
    ["2026-01-01", 15, "2026-01-16"],
    ["2026-01-01", 30, "2026-01-31"],
    ["2026-12-20", 15, "2027-01-04"],
    ["2024-02-28", 1, "2024-02-29"],
    ["2025-02-28", 1, "2025-03-01"],
    ["2026-03-01", -1, "2026-02-28"],
  ])("adds calendar days to %s", (day, count, expected) => {
    expect(addDays(day, count)).toBe(expected);
  });

  it.each([
    ["2026-01-10", "2026-01-09", 0],
    ["2026-01-10", "2026-01-10", 0],
    ["2026-01-10", "2026-01-11", 1],
    ["2026-01-10", "2026-01-15", 5],
    ["2024-02-28", "2024-03-01", 2],
    ["2026-12-30", "2027-01-02", 3],
  ])("calculates overdue days from %s through %s", (due, end, expected) => {
    expect(overdueDays(due, end)).toBe(expected);
  });
});

describe("library local date", () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ["2026-12-31T18:29:59Z", "2026-12-31"],
    ["2026-12-31T18:30:00Z", "2027-01-01"],
    ["2024-02-28T19:00:00Z", "2024-02-29"],
    ["2026-01-01T00:00:00Z", "2026-01-01"],
  ])("uses the Kolkata date at %s", (instant, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(instant));
    expect(libraryToday()).toBe(expected);
  });
});

describe("fixed library rules", () => {
  it("uses the required borrowing periods, limits, fine and renewal count", () => {
    expect(defaultRules).toMatchObject({
      studentBorrowDays: 15,
      teacherBorrowDays: 30,
      maxBooksPerStudent: 3,
      maxBooksPerTeacher: 3,
      dailyFinePaise: 200,
      maxRenewals: 1,
    });
  });
});
