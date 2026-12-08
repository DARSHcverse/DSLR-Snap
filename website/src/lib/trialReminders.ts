import { TRIAL_DAYS } from "./plans";

const DAY = 86_400_000;
/** The first reminder goes when this many days (or fewer) are left. */
export const REMIND_DAYS_BEFORE = 3;

export interface TrialReminderRow {
  machine_hash: string;
  started_at: string;
  extended_until: string | null;
  reminder_email: string | null;
}

export interface DueReminder {
  machine: string;
  email: string;
  kind: "ending" | "ended";
  endsAt: number;
  /** Once per trial end date: extending a trial earns it a fresh reminder. */
  onceKey: string;
}

export const trialEnd = (r: Pick<TrialReminderRow, "started_at" | "extended_until">) =>
  Math.max(Date.parse(r.started_at) + TRIAL_DAYS * DAY, r.extended_until ? Date.parse(r.extended_until) : 0);

/**
 * Which reminders the daily job should send: "ending" in the last 3 days, "ended" within 3 days
 * after the end (so a missed run still sends it, but nobody hears about a trial from months ago).
 */
export function remindersDue(rows: TrialReminderRow[], now: number): DueReminder[] {
  return rows.flatMap((r) => {
    if (!r.reminder_email) return [];
    const endsAt = trialEnd(r);
    const kind = endsAt > now ? (endsAt - now <= REMIND_DAYS_BEFORE * DAY ? "ending" : null) : now - endsAt <= 3 * DAY ? "ended" : null;
    if (!kind) return [];
    const day = new Date(endsAt).toISOString().slice(0, 10);
    return [{ machine: r.machine_hash, email: r.reminder_email, kind, endsAt, onceKey: `trial-${kind}:${r.machine_hash}:${day}` }];
  });
}

/** A plain, sane email address (the database checks the same shape). */
export function cleanReminderEmail(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const e = s.trim().toLowerCase();
  return e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}
