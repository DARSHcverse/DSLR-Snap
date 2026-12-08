import { describe, expect, it } from "vitest";
import { cleanReminderEmail, remindersDue, type TrialReminderRow } from "./trialReminders";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 8, 10);
const M = "a".repeat(64);
const row = (startedDaysAgo: number, o: Partial<TrialReminderRow> = {}): TrialReminderRow => ({
  machine_hash: M,
  started_at: new Date(NOW - startedDaysAgo * DAY).toISOString(),
  extended_until: null,
  reminder_email: "op@example.com",
  ...o,
});

describe("remindersDue", () => {
  it("says nothing early in the trial, or without an address", () => {
    expect(remindersDue([row(5), row(12, { reminder_email: null })], NOW)).toEqual([]);
  });

  it("warns in the last 3 days, then once more when it has ended", () => {
    expect(remindersDue([row(11)], NOW)).toMatchObject([{ kind: "ending", email: "op@example.com" }]);
    expect(remindersDue([row(13.9)], NOW)[0].kind).toBe("ending");
    expect(remindersDue([row(15)], NOW)[0].kind).toBe("ended");
  });

  it("doesn't email about a trial that ended long ago", () => {
    expect(remindersDue([row(40)], NOW)).toEqual([]);
  });

  it("keys each reminder to the trial's end date, so an extension gets a new one", () => {
    const [a] = remindersDue([row(12)], NOW);
    const [b] = remindersDue([row(12, { extended_until: new Date(NOW + 3 * DAY).toISOString() })], NOW);
    expect(a.onceKey).toMatch(/^trial-ending:a{64}:\d{4}-\d{2}-\d{2}$/);
    expect(b.kind).toBe("ending");
    expect(b.onceKey).not.toBe(a.onceKey);
  });
});

describe("cleanReminderEmail", () => {
  it("accepts ordinary addresses, lower-cased and trimmed", () => {
    expect(cleanReminderEmail("  Op@Example.COM ")).toBe("op@example.com");
  });
  it("refuses anything else", () => {
    for (const bad of ["", "nope", "a@b", "a b@c.com", "a@b.com\nBcc: x@y.com", 7, null, `${"a".repeat(250)}@b.com`]) expect(cleanReminderEmail(bad)).toBeNull();
  });
});
