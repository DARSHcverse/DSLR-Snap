"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminHref, audit, requireAdmin } from "@/lib/admin/server";
import { TRIAL_DAYS } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase/server";

const DAY = 86_400_000;

/**
 * Gives one booth computer more free-trial days (e.g. someone testing before a booked event). The
 * app picks it up at its next check, within a few hours, or at once when they press Check again.
 */
export async function extendTrial(form: FormData): Promise<void> {
  await requireAdmin();
  const machine = String(form.get("machine") ?? "");
  const days = Number(form.get("days"));
  if (!/^[0-9a-f]{64}$/.test(machine) || ![7, 14, 30].includes(days)) redirect(adminHref("website"));
  const db = supabaseAdmin();
  const { data } = await db.from("app_trials").select("started_at, extended_until").eq("machine_hash", machine).single();
  if (!data) redirect(adminHref("website"));
  const end = Math.max(Date.parse(data.started_at) + TRIAL_DAYS * DAY, data.extended_until ? Date.parse(data.extended_until) : 0);
  const until = new Date(Math.max(Date.now(), end) + days * DAY).toISOString();
  await db.from("app_trials").update({ extended_until: until }).eq("machine_hash", machine);
  await audit("trial.extended", {}, { machine: machine.slice(0, 12), days, until });
  revalidatePath(adminHref("website"));
  redirect(adminHref("website#trials"));
}
