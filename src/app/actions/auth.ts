"use server";
import { str } from "@/lib/form";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { SESSION_COOKIE } from "@/lib/session";
import { setSessionCookie } from "@/lib/auth-cookie";
import { audit } from "@/lib/services";
import { sessionUser } from "@/lib/auth";

/** Anti force brute (mémoire du serveur) : 5 essais ratés par identifiant et 50 par adresse IP, par tranche de 15 minutes */
const attempts = new Map<string, { n: number; until: number }>();
const WINDOW = 15 * 60_000;
const blocked = (key: string, max: number) => { const a = attempts.get(key); return !!a && a.until > Date.now() && a.n >= max; };
const fail = (key: string) => { const a = attempts.get(key); attempts.set(key, { n: (a && a.until > Date.now() ? a.n : 0) + 1, until: Date.now() + WINDOW }); };

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

export async function login(_: unknown, fd: FormData) {
  const email = str(fd.get("email")).trim().toLowerCase();
  const password = str(fd.get("password"));
  const ip = await clientIp();
  if (blocked(`u:${email}`, 5) || blocked(`ip:${ip}`, 50)) return { error: "Trop de tentatives. Réessayez dans quelques minutes." };
  const [u] = await db.select().from(users).where(eq(sql`lower(${users.email})`, email));
  if (!u || !u.active || !(await bcrypt.compare(password, u.passwordHash))) {
    fail(`u:${email}`); fail(`ip:${ip}`);
    if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < Date.now()) attempts.delete(k);
    return { error: "Identifiants incorrects." };
  }
  attempts.delete(`u:${email}`);
  await setSessionCookie({ uid: u.id, role: u.role, name: u.name, mcp: u.mustChangePassword });
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await audit(u.id, "login", "user", u.id, `Connexion de ${u.name}`, { ip });
  redirect(u.mustChangePassword ? "/compte?premiere=1" : "/");
}

/** Changement de son propre mot de passe (obligatoire à la première connexion) */
export async function changeOwnPassword(_: { error?: string; ok?: string } | null, fd: FormData): Promise<{ error?: string; ok?: string } | null> {
  const u = await sessionUser();
  if (!u) redirect("/login");
  const current = str(fd.get("current")), next = str(fd.get("next")), confirm = str(fd.get("confirm"));
  if (!(await bcrypt.compare(current, u.passwordHash))) return { error: "Mot de passe actuel incorrect." };
  if (next.length < 10) return { error: "Le nouveau mot de passe doit faire au moins 10 caractères." };
  if (!/[a-zA-Z]/.test(next) || !/\d/.test(next)) return { error: "Le nouveau mot de passe doit contenir des lettres et des chiffres." };
  if (next !== confirm) return { error: "La confirmation ne correspond pas." };
  if (next === current) return { error: "Le nouveau mot de passe doit être différent de l'actuel." };
  const first = u.mustChangePassword;
  // passwordChangedAt révoque les autres sessions ouvertes ; la session courante est ré-émise juste après
  await db.update(users).set({ passwordHash: await bcrypt.hash(next, 10), mustChangePassword: false, passwordChangedAt: new Date() }).where(eq(users.id, u.id));
  await setSessionCookie({ uid: u.id, role: u.role, name: u.name, mcp: false });
  await audit(u.id, "password", "user", u.id, `${u.name} a changé son mot de passe`);
  if (first) redirect("/");
  return { ok: "Mot de passe modifié. Vos autres sessions ont été fermées." };
}

/** Coordonnées affichées aux clients (téléphone) */
export async function updateOwnProfile(_: { error?: string; ok?: string } | null, fd: FormData): Promise<{ error?: string; ok?: string } | null> {
  const u = await sessionUser();
  if (!u) redirect("/login");
  await db.update(users).set({ phone: str(fd.get("phone")).trim().slice(0, 40) }).where(eq(users.id, u.id));
  return { ok: "Profil enregistré." };
}

export async function logout() {
  const u = await sessionUser();
  if (u) await audit(u.id, "logout", "user", u.id, `Déconnexion de ${u.name}`);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
