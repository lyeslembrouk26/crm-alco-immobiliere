"use server";
import { extFor, str } from "@/lib/form";
import { setSessionCookie } from "@/lib/auth-cookie";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { referentials, salesCenters, users } from "@/db/schema";
import { uploadDir } from "@/lib/access";
import { requirePerm } from "@/lib/auth";
import { REFERENTIAL_KINDS, ROLES } from "@/lib/constants";
import { audit } from "@/lib/services";
import { getSettings, saveSetting, type Phase, type PlanStep, type RulesSettings } from "@/lib/settings";
import type { ActionState } from "./fiche";

const admin = () => requirePerm("admin");
const g = (fd: FormData, k: string) => str(fd.get(k)).trim();
const pgErr = (e: unknown) => ((e as { code?: string }).code === "23505" ? "Cette valeur existe déjà." : (e as Error).message);
const refresh = () => { revalidatePath("/parametres"); revalidatePath("/", "layout"); };

/* Référentiels */
export async function addReferential(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const kind = g(fd, "kind"), label = g(fd, "label");
  if (!REFERENTIAL_KINDS.some((k) => k.key === kind) || !label) return { error: "Valeur invalide." };
  const [{ max }] = (await db.execute(sql`SELECT coalesce(max(sort_order), 0) + 1 AS max FROM referentials WHERE kind = ${kind}`)).rows as { max: number }[];
  try { await db.insert(referentials).values({ kind, label, sortOrder: Number(max) }); } catch (e) { return { error: pgErr(e) }; }
  await audit(u.id, "create", "referential", null, `Référentiel ${kind} : ajout de « ${label} »`);
  refresh();
  return { ok: "Ajouté" };
}
export async function toggleReferential(id: number, active: boolean) {
  await admin();
  await db.update(referentials).set({ active }).where(eq(referentials.id, id));
  refresh();
}
export async function deleteReferential(id: number) {
  const u = await admin();
  const [r] = await db.delete(referentials).where(eq(referentials.id, id)).returning();
  if (r) await audit(u.id, "delete", "referential", id, `Référentiel ${r.kind} : suppression de « ${r.label} »`);
  refresh();
}

/* Sales centers */
export async function saveSalesCenter(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const v = { name: g(fd, "name"), address: g(fd, "address"), mapsUrl: g(fd, "mapsUrl"), active: fd.get("active") !== "off" };
  if (!v.name) return { error: "Nom requis." };
  if (id) await db.update(salesCenters).set(v).where(eq(salesCenters.id, id));
  else await db.insert(salesCenters).values(v);
  await audit(u.id, id ? "update" : "create", "sales_center", id, `Sales center « ${v.name} » enregistré`);
  refresh();
  return { ok: "Enregistré" };
}

/* Société & identité */
export async function saveCompany(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const { company } = await getSettings();
  const next = { ...company };
  for (const k of Object.keys(company) as (keyof typeof company)[]) if (fd.has(k)) next[k] = g(fd, k);
  if (!next.name) return { error: "Le nom commercial est obligatoire." };
  await saveSetting("company", next);
  await audit(u.id, "update", "settings", null, "Informations société mises à jour");
  refresh();
  return { ok: "Informations enregistrées" };
}

export async function uploadBranding(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const { branding } = await getSettings();
  const next = { ...branding };
  if (fd.get("resetLogos") === "1") {
    await saveSetting("branding", { ...branding, logo: "", logoDark: "" });
    await audit(u.id, "update", "settings", null, "Logos par défaut rétablis");
    refresh();
    return { ok: "Logos par défaut rétablis" };
  }
  await mkdir(uploadDir(), { recursive: true });
  for (const key of ["logo", "logoDark"] as const) {
    const f = fd.get(key);
    if (!(f instanceof File) || !f.size) continue;
    if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(f.type)) return { error: "Logo : PNG, JPG, WEBP ou SVG." };
    if (f.size > 2 * 1024 * 1024) return { error: "Logo trop lourd (2 Mo max)." };
    const name = `brand-${key.toLowerCase()}-${randomUUID().slice(0, 8)}${extFor(f.type)}`;
    await writeFile(path.join(uploadDir(), name), Buffer.from(await f.arrayBuffer()));
    next[key] = name;
  }
  await saveSetting("branding", next);
  await audit(u.id, "update", "settings", null, "Logos mis à jour");
  refresh();
  return { ok: "Logos enregistrés" };
}

/** Page de connexion : visuel (photo ou perspective d'une résidence), légende, signature */
export async function saveLoginPage(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const { branding } = await getSettings();
  if (fd.get("resetLogin") === "1") {
    await saveSetting("branding", { ...branding, loginImage: "", loginCaption: "", loginWordmark: "" });
    await audit(u.id, "update", "settings", null, "Page de connexion : visuel par défaut rétabli");
    refresh();
    return { ok: "Page de connexion rétablie" };
  }
  const next = { ...branding, loginCaption: g(fd, "loginCaption").slice(0, 60), loginWordmark: g(fd, "loginWordmark").slice(0, 24) };
  const f = fd.get("loginImage");
  if (f instanceof File && f.size) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return { error: "Visuel : JPG, PNG ou WEBP." };
    if (f.size > 5 * 1024 * 1024) return { error: "Visuel trop lourd (5 Mo max)." };
    await mkdir(uploadDir(), { recursive: true });
    const name = `brand-loginimage-${randomUUID().slice(0, 8)}${extFor(f.type)}`;
    await writeFile(path.join(uploadDir(), name), Buffer.from(await f.arrayBuffer()));
    next.loginImage = name;
  }
  await saveSetting("branding", next);
  await audit(u.id, "update", "settings", null, "Page de connexion mise à jour");
  refresh();
  return { ok: "Page de connexion enregistrée" };
}

/* Règles commerciales */
export async function saveRules(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const { rules } = await getSettings();
  const n = (k: keyof RulesSettings, min: number, max: number) => {
    const v = Number(g(fd, k).replace(",", "."));
    return isNaN(v) ? (rules[k] as number) : Math.max(min, Math.min(max, v));
  };
  const next: RulesSettings = {
    optionDays: n("optionDays", 1, 60), optionReminderHours: n("optionReminderHours", 1, 168), discountApprovalPct: n("discountApprovalPct", 0, 50),
    commissionPct: n("commissionPct", 0, 20), slaFirstContactHours: n("slaFirstContactHours", 1, 720),
    assignmentMode: g(fd, "assignmentMode") === "tour" ? "tour" : "charge", proposalValidityDays: n("proposalValidityDays", 1, 90),
    fundsCallDays: n("fundsCallDays", 1, 90), debtRatio: n("debtRatio", 10, 60), defaultRate: n("defaultRate", 0, 20), defaultYears: n("defaultYears", 1, 30),
  };
  await saveSetting("rules", next);
  await audit(u.id, "update", "settings", null, "Règles commerciales mises à jour", next);
  refresh();
  return { ok: "Règles enregistrées" };
}

/* Échéancier type */
export async function savePlan(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const labels = fd.getAll("label").map(str), pcts = fd.getAll("pct").map((x) => Number(str(x).replace(",", "."))), keys = fd.getAll("phaseKey").map(str);
  const plan: PlanStep[] = labels.map((label, i) => ({ key: `t${i + 1}`, label: label.trim(), pct: pcts[i] || 0, phaseKey: keys[i] || "" })).filter((p) => p.label && p.pct > 0);
  const total = Math.round(plan.reduce((a, p) => a + p.pct, 0) * 1000) / 1000;
  if (!plan.length) return { error: "Au moins une tranche." };
  if (total !== 100) return { error: `Le total doit faire 100 % (actuellement ${total} %).` };
  await saveSetting("plan", plan);
  await audit(u.id, "update", "settings", null, "Échéancier type mis à jour", { plan });
  refresh();
  return { ok: "Échéancier enregistré (s'applique aux nouvelles ventes)" };
}

/* Phases de chantier */
export async function savePhases(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await admin();
  const labels = fd.getAll("label").map((x) => str(x).trim()), keys = fd.getAll("key").map(str);
  const phases: Phase[] = labels.map((label, i) => ({ key: keys[i] || label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").slice(0, 30), label })).filter((p) => p.label);
  if (!phases.length) return { error: "Au moins une phase." };
  await saveSetting("phases", phases);
  await audit(u.id, "update", "settings", null, "Phases de chantier mises à jour");
  refresh();
  return { ok: "Phases enregistrées" };
}

/* Utilisateurs */
export async function saveUser(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const me = await admin();
  const role = g(fd, "role") as (typeof ROLES)[number]["key"];
  if (!ROLES.some((r) => r.key === role)) return { error: "Rôle invalide." };
  if (role === "admin" && me.role !== "admin") return { error: "Seul un administrateur peut créer un administrateur." };
  const v = {
    name: g(fd, "name"), email: g(fd, "email").toLowerCase(), phone: g(fd, "phone"), role, active: fd.get("active") !== "off",
    available: fd.get("available") !== "off", residenceIds: fd.getAll("residenceIds").map(Number).filter(Boolean),
    commissionPct: g(fd, "commissionPct") ? String(Number(g(fd, "commissionPct").replace(",", "."))) : null,
  };
  if (!v.name || !v.email) return { error: "Nom et email requis." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: "Email de connexion invalide." };
  const pass = g(fd, "password");
  if ((!id && pass.length < 8) || (pass && pass.length < 8)) return { error: "Mot de passe : 8 caractères minimum." };
  if (id === me.id && (!v.active || v.role !== me.role)) return { error: "Vous ne pouvez pas modifier votre propre rôle ou vous désactiver." };
  try {
    // Un mot de passe défini par l'administrateur est provisoire : la personne devra le changer à sa prochaine connexion
    // passwordChangedAt ferme les sessions déjà ouvertes avec l'ancien mot de passe
    if (id) await db.update(users).set({ ...v, ...(pass ? { passwordHash: await bcrypt.hash(pass, 10), mustChangePassword: id !== me.id, passwordChangedAt: new Date() } : {}) }).where(eq(users.id, id));
    else await db.insert(users).values({ ...v, passwordHash: await bcrypt.hash(pass, 10), mustChangePassword: true });
    if (id === me.id && pass) await setSessionCookie({ uid: me.id, role: me.role, name: v.name, mcp: false });
  } catch (e) { return { error: pgErr(e) }; }
  await audit(me.id, id ? "update" : "create", "user", id, `${id ? "Mise à jour" : "Création"} de l'utilisateur ${v.name} (${v.role})${pass && id ? " — mot de passe réinitialisé" : ""}`);
  revalidatePath("/utilisateurs");
  return { ok: "Utilisateur enregistré" };
}
