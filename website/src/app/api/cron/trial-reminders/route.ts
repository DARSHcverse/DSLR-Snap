import { timingSafeEqual } from "node:crypto";
import { entitlementFor } from "@/lib/account";
import { accountsEnabled } from "@/lib/config";
import { sendEmail } from "@/lib/email/send";
import { trialEnded, trialEnding } from "@/lib/email/templates";
import { supabaseAdmin } from "@/lib/supabase/server";
import { remindersDue, type TrialReminderRow } from "@/lib/trialReminders";

/**
 * Daily (vercel.json): emails operators who asked for it that their trial ends in 3 days, then that
 * it has ended. Skips computers that are signed in to a paid plan. Each email goes once (email_log).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!accountsEnabled) return Response.json({ sent: 0 });

  const db = supabaseAdmin();
  const now = Date.now();
  // Trials that started recently enough to be near their end (extended ones are rare; a year covers them).
  const { data, error } = await db
    .from("app_trials")
    .select("machine_hash, started_at, extended_until, reminder_email")
    .not("reminder_email", "is", null)
    .gte("started_at", new Date(now - 365 * 86_400_000).toISOString())
    .limit(1000);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const due = remindersDue((data ?? []) as TrialReminderRow[], now);
  if (!due.length) return Response.json({ sent: 0 });

  const { data: owners } = await db.from("devices").select("machine_hash, user_id").is("revoked_at", null).in("machine_hash", due.map((d) => d.machine));
  const ownerOf = new Map((owners ?? []).map((o) => [o.machine_hash as string, o.user_id as string]));

  let sent = 0;
  for (const d of due) {
    const owner = ownerOf.get(d.machine);
    if (owner && (await entitlementFor(owner).catch(() => null))?.active) continue; // they paid
    const ok = await sendEmail({
      to: d.email,
      email: d.kind === "ending" ? trialEnding({ endsAt: d.endsAt }) : trialEnded(),
      template: d.kind === "ending" ? "trial_ending" : "trial_ended",
      onceKey: d.onceKey,
    });
    if (ok) sent++;
  }
  return Response.json({ sent, due: due.length });
}
