import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/auth";
import { touchActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

/** Battement de présence (onglet du CRM ouvert et visible) */
export async function POST() {
  const u = await sessionUser();
  if (!u) return new NextResponse(null, { status: 401 });
  await touchActivity(u.id);
  return new NextResponse(null, { status: 204 });
}
