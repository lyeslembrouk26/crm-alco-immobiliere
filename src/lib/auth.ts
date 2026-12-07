import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "./session";
import type { Role } from "./constants";
import { can, type Permission } from "./permissions";

/**
 * Personne connectée : session signée valide, compte actif, et session ouverte APRÈS le dernier
 * changement / réinitialisation du mot de passe (les anciennes sessions sont ainsi révoquées).
 * Peut encore avoir un mot de passe provisoire à remplacer.
 */
export const sessionUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = await verifySession(token);
  if (!s) return null;
  const [u] = await db.select().from(users).where(eq(users.id, s.uid));
  if (!u || !u.active) return null;
  if (u.passwordChangedAt && (s.iat ?? 0) < Math.floor(u.passwordChangedAt.getTime() / 1000)) return null;
  return u;
});

/** Personne pleinement autorisée (mot de passe provisoire déjà remplacé) — pour les routes API */
export const currentUser = cache(async (): Promise<User | null> => {
  const u = await sessionUser();
  return u && !u.mustChangePassword ? u : null;
});

/** Session présente mais invalide (compte désactivé, session révoquée…) → on purge le cookie (évite toute boucle) */
async function bounce(): Promise<never> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  redirect(token ? "/logout" : "/login");
}

export async function requireUser(roles?: Role[]): Promise<User> {
  const u = await sessionUser();
  if (!u) return bounce();
  if (u.mustChangePassword) redirect("/compte?premiere=1");
  if (roles && !roles.includes(u.role)) redirect("/");
  return u;
}
/** Espace « Mon compte » et menu : accessibles même avec un mot de passe provisoire */
export async function requireAccountUser(): Promise<User> {
  const u = await sessionUser();
  if (!u) return bounce();
  return u;
}
export async function requirePerm(p: Permission): Promise<User> {
  const u = await sessionUser();
  if (!u) return bounce();
  if (u.mustChangePassword) redirect("/compte?premiere=1");
  if (!can(u, p)) redirect("/");
  return u;
}

export const canSeeAll = (u: User) => can(u, "seeAllContacts");
export const isAdmin = (u: User) => can(u, "admin");
export const canManageReservations = (u: User) => can(u, "reserve");
