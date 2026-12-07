import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { uploadDir } from "@/lib/access";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };

/** Logos téléversés (publics : affichés aussi sur la page de connexion) */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = path.basename((await params).name);
  if (!/^brand-[a-z0-9-]+\.(png|jpe?g|webp|svg)$/i.test(name)) return new NextResponse("Not found", { status: 404 });
  const buf = await readFile(path.join(uploadDir(), name)).catch(() => null);
  if (!buf) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "public, max-age=300", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
  });
}
