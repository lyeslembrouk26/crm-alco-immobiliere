import "server-only";
import { eq } from "drizzle-orm";
import path from "path";
import { db } from "@/db";
import { contacts, type User } from "@/db/schema";

export async function loadContactFor(u: User, id: number) {
  const [c] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!c) throw new Error("Fiche introuvable");
  if (u.role === "commercial" && c.commercialId && c.commercialId !== u.id) throw new Error("Accès refusé à cette fiche");
  return c;
}
export const uploadDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || (process.env.VERCEL ? "/tmp/uploads" : "./uploads"));
