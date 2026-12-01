import { describe, expect, it } from "vitest";
import { nextCronOccurrence, parseCronExpression } from "../../src/automation/cron.js";

describe("cron expression parser", () => {
  it("computes the next stepped minute in UTC", () => {
    const after = Date.parse("2026-12-02T12:02:30.000Z");
    expect(new Date(nextCronOccurrence("*/5 * * * *", "UTC", after)).toISOString()).toBe("2026-12-02T12:05:00.000Z");
  });

  it("supports weekday ranges and timezone-local times", () => {
    const fridayAfter = Date.parse("2026-12-04T10:00:00.000Z");
    expect(new Date(nextCronOccurrence("0 9 * * 1-5", "UTC", fridayAfter)).toISOString()).toBe("2026-12-07T09:00:00.000Z");
    const localMorning = Date.parse("2026-12-02T00:00:00.000Z");
    expect(new Date(nextCronOccurrence("0 9 * * *", "Asia/Kolkata", localMorning)).toISOString()).toBe("2026-12-02T03:30:00.000Z");
  });

  it("finds leap-day schedules beyond a one-year search window", () => {
    const after = Date.parse("2026-03-01T00:00:00.000Z");
    expect(new Date(nextCronOccurrence("0 0 29 2 *", "UTC", after)).toISOString()).toBe("2028-02-29T00:00:00.000Z");
  });

  it("treats stepped calendar fields as restricted for day-of-month/day-of-week rules", () => {
    const after = Date.parse("2026-12-02T08:00:00.000Z");
    expect(new Date(nextCronOccurrence("0 9 */2 * 1", "UTC", after)).toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("fails bounded search for impossible calendar dates", () => {
    const after = Date.parse("2026-03-01T00:00:00.000Z");
    expect(() => nextCronOccurrence("0 0 31 2 *", "UTC", after)).toThrow(/within eight years/);
  });

  it("rejects invalid fields, ranges, and timezones", () => {
    expect(() => parseCronExpression("* * * *")).toThrow(/five fields/);
    expect(() => parseCronExpression("61 * * * *")).toThrow(/out of range/);
    expect(() => parseCronExpression("5-2 * * * *")).toThrow(/must not wrap/);
    expect(() => nextCronOccurrence("* * * * *", "Not/A_Timezone", Date.now())).toThrow();
  });
});
