import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { uploadDir } from "@/lib/access";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

/** Visuels des résidences (utilisateurs connectés) */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!(await currentUser())) return new NextResponse("Unauthorized", { status: 401 });
  const name = path.basename((await params).name);
  if (!/^res-\d+-[a-z0-9]+\.(png|jpe?g|webp)$/i.test(name)) return new NextResponse("Not found", { status: 404 });
  const buf = await readFile(path.join(uploadDir(), name)).catch(() => null);
  // Visuel de démonstration absent du disque (hébergement sans stockage persistant) : image livrée avec le CRM
  if (!buf && /-oceane\.jpg$/i.test(name)) return NextResponse.redirect(new URL("/brand/oceane.jpg", req.url));
  if (!buf) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": TYPES[path.extname(name).toLowerCase()] ?? "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
