import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runMaintenance } from "@/lib/maintenance";

/** Planificateur externe : GET /api/cron?key=CRON_SECRET */
export async function GET(req: NextRequest) {
  const key = process.env.CRON_SECRET ?? "";
  const got = req.nextUrl.searchParams.get("key") ?? req.headers.get("x-cron-key") ?? "";
  const a = Buffer.from(got), b = Buffer.from(key);
  if (!key || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "Clé invalide" }, { status: 401 });
  const report = await runMaintenance(true);
  return NextResponse.json({ ok: true, ...report });
}
