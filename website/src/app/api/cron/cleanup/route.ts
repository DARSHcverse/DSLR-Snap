import { timingSafeEqual } from "node:crypto";
import { accountsEnabled } from "@/lib/config";
import { type GalleryFile, RETENTION_DAYS } from "@/lib/gallery";
import { removeFiles } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/server";

const BATCH = 200;

/**
 * Daily (vercel.json): deletes gallery sessions older than the retention period, files first.
 * Vercel sends "Authorization: Bearer $CRON_SECRET"; anything else is refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!accountsEnabled) return Response.json({ deleted: 0 });

  const db = supabaseAdmin();
  // Website visit and click records are kept for 13 months, enough to compare a year on year.
  await db.from("site_events").delete().lt("at", new Date(Date.now() - 400 * 86_400_000).toISOString());
  // Trial records: 2 years after the computer last checked in (privacy policy).
  await db.from("app_trials").delete().lt("last_seen_at", new Date(Date.now() - 730 * 86_400_000).toISOString());
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
  const { data: old } = await db.from("gallery_sessions").select("id, files").lt("created_at", cutoff).limit(BATCH);
  const rows = (old ?? []) as { id: string; files: GalleryFile[] }[];
  if (!rows.length) return Response.json({ deleted: 0 });

  const paths = rows.flatMap((r) => r.files.map((f) => f.path));
  try {
    await removeFiles(paths);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "delete failed" }, { status: 500 }); // rows stay; retried tomorrow
  }
  await db.from("gallery_sessions").delete().in("id", rows.map((r) => r.id));
  return Response.json({ deleted: rows.length, more: rows.length === BATCH });
}
