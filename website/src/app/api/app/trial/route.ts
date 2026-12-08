import { isMachineHash, signTrial } from "@/lib/appAuth";
import { fail, notConfigured, readJson } from "@/lib/appApi";
import { licencePrivateKey } from "@/lib/config";
import { ipFrom, overLimit, tooMany } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabase/server";

/**
 * The app's free trial. No account needed: the computer's one-way fingerprint is the key, so the
 * first ask starts the trial and every later one (also after a reinstall) returns the same dates,
 * signed so the app can check them offline and nobody can edit them.
 */
export async function POST(request: Request) {
  if (await overLimit("appTrial", ipFrom(request.headers))) return tooMany();
  const off = notConfigured();
  if (off) return off;
  const body = await readJson(request);
  if (!isMachineHash(body?.machine)) return fail(400, "invalid_request", "Bad request.");
  const { data, error } = await supabaseAdmin().rpc("app_trial_check", { p_machine: body.machine });
  const row = (data as { started_at: string; extended_until: string | null }[] | null)?.[0];
  if (error || !row) {
    console.error("trial check:", error?.message ?? "no row");
    return fail(503, "unavailable", "Couldn't check the free trial. Try again in a minute.");
  }
  const trial = signTrial(
    { machineHash: body.machine as string, startedAt: Date.parse(row.started_at), extendedUntil: row.extended_until ? Date.parse(row.extended_until) : null, now: Date.now() },
    licencePrivateKey,
  );
  return Response.json({ trial });
}
