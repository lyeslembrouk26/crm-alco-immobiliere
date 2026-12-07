import { parseId } from "@/lib/params";
import { readFile } from "fs/promises";
import path from "path";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { loadContactFor, uploadDir } from "@/lib/access";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const [d] = await db.select().from(documents).where(eq(documents.id, id));
  if (!d) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  try { await loadContactFor(u, d.contactId); } catch { return NextResponse.json({ error: "Accès refusé" }, { status: 403 }); }
  const buf = await readFile(path.join(uploadDir(), path.basename(d.storedName))).catch(() => null);
  if (!buf) return NextResponse.json({ error: "Fichier absent du stockage" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename="${d.filename.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(d.filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
