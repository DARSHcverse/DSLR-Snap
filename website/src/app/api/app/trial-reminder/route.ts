import { isMachineHash } from "@/lib/appAuth";
import { fail, notConfigured, readJson } from "@/lib/appApi";
import { ipFrom, overLimit, tooMany } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { cleanReminderEmail } from "@/lib/trialReminders";

/**
 * "Email me before my trial ends", from the app. Only for a computer whose trial has started, and
 * only two emails ever go to the address (3 days left, then ended). An empty email clears it.
 */
export async function POST(request: Request) {
  if (await overLimit("appTrialReminder", ipFrom(request.headers))) return tooMany();
  const off = notConfigured();
  if (off) return off;
  const body = await readJson(request);
  if (!isMachineHash(body?.machine)) return fail(400, "invalid_request", "Bad request.");
  const clearing = body?.email === "" || body?.email === null;
  const email = clearing ? null : cleanReminderEmail(body?.email);
  if (!clearing && !email) return fail(400, "invalid_email", "That email address doesn't look right.");
  const { data, error } = await supabaseAdmin()
    .from("app_trials")
    .update({ reminder_email: email, reminder_at: email ? new Date().toISOString() : null })
    .eq("machine_hash", body.machine as string)
    .select("machine_hash");
  if (error) {
    console.error("trial reminder:", error.message);
    return fail(503, "unavailable", "Couldn't save that. Try again in a minute.");
  }
  if (!data?.length) return fail(409, "no_trial", "Connect to the internet once to start the free trial first.");
  return Response.json({ ok: true, email });
}
