"use server";
import { extFor, str } from "@/lib/form";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { lots, priceHistory, residencePhases, residences } from "@/db/schema";
import { uploadDir } from "@/lib/access";
import { requirePerm } from "@/lib/auth";
import { fmtDZD, parseMoney } from "@/lib/format";
import { audit, idsByRoles, managersIds, notifyUsers, notifyWaitlistForLot } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { callFundsForPhase } from "./sales";
import type { ActionState } from "./fiche";

const g = (fd: FormData, k: string) => str(fd.get(k)).trim();
const pgErr = (e: unknown) => ((e as { code?: string }).code === "23505" ? "Cette valeur existe déjà." : (e as Error).message);
const refresh = (id?: number) => { revalidatePath("/programmes"); revalidatePath("/stock"); if (id) revalidatePath(`/programmes/${id}`); };

export async function saveResidence(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageStock");
  const v = {
    name: g(fd, "name"), code: g(fd, "code").toUpperCase().slice(0, 6), commune: g(fd, "commune"), wilaya: g(fd, "wilaya"), address: g(fd, "address"),
    description: g(fd, "description"), permitNumber: g(fd, "permitNumber"), worksStartDate: g(fd, "worksStartDate") || null, deliveryDate: g(fd, "deliveryDate") || null,
    progress: Math.max(0, Math.min(100, Number(g(fd, "progress")) || 0)), brochureUrl: g(fd, "brochureUrl"), mapsUrl: g(fd, "mapsUrl"),
    salesCenterId: Number(g(fd, "salesCenterId")) || null, active: fd.get("active") !== "off",
  };
  if (!v.name) return { error: "Nom requis." };
  let rid = id;
  try {
    if (id) await db.update(residences).set(v).where(eq(residences.id, id));
    else rid = (await db.insert(residences).values(v).returning())[0].id;
  } catch (e) { return { error: pgErr(e) }; }
  await audit(u.id, id ? "update" : "create", "residence", rid, `${id ? "Mise à jour" : "Création"} de la résidence ${v.name}`);
  refresh(rid ?? undefined);
  return { ok: "Résidence enregistrée" };
}

export async function uploadResidenceImage(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageStock");
  const f = fd.get("image");
  if (!(f instanceof File) || !f.size) return { error: "Aucune image." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return { error: "Format JPG, PNG ou WEBP." };
  if (f.size > 4 * 1024 * 1024) return { error: "Image trop lourde (4 Mo max)." };
  await mkdir(uploadDir(), { recursive: true });
  const name = `res-${id}-${randomUUID().slice(0, 8)}${extFor(f.type)}`;
  await writeFile(path.join(uploadDir(), name), Buffer.from(await f.arrayBuffer()));
  await db.update(residences).set({ imageName: name }).where(eq(residences.id, id));
  await audit(u.id, "update", "residence", id, "Visuel de la résidence mis à jour");
  refresh(id);
  return { ok: "Visuel mis à jour" };
}

/** Avancement du chantier : dates prévue / atteinte. Une phase atteinte déclenche l'appel de fonds correspondant. */
export async function savePhase(residenceId: number, phaseKey: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("managePhases");
  const { phases } = await getSettings();
  const label = phases.find((p) => p.key === phaseKey)?.label ?? phaseKey;
  const [prev] = await db.select().from(residencePhases).where(and(eq(residencePhases.residenceId, residenceId), eq(residencePhases.phaseKey, phaseKey)));
  const reachedAt = g(fd, "reachedAt") || null;
  const v = { plannedDate: g(fd, "plannedDate") || null, reachedAt, notes: g(fd, "notes") };
  await db.insert(residencePhases).values({ residenceId, phaseKey, ...v })
    .onConflictDoUpdate({ target: [residencePhases.residenceId, residencePhases.phaseKey], set: v });
  const [res] = await db.select().from(residences).where(eq(residences.id, residenceId));
  let called = 0;
  if (reachedAt && !prev?.reachedAt) {
    called = await callFundsForPhase(residenceId, phaseKey);
    await audit(u.id, "phase", "residence", residenceId, `${res.name} : phase « ${label} » atteinte le ${reachedAt} — ${called} appel(s) de fonds`);
    await notifyUsers([...(await managersIds()), ...(await idsByRoles(["adv"]))], "Phase de chantier atteinte",
      `${res.name} : ${label}\n${called} appel(s) de fonds émis`, `/programmes/${residenceId}?tab=avancement`);
  }
  refresh(residenceId); revalidatePath("/encaissements"); revalidatePath("/ventes");
  return { ok: called ? `Phase enregistrée — ${called} appel(s) de fonds émis (lettres à imprimer)` : "Phase enregistrée" };
}

/** Lots — ajout unitaire ou en série (ex. A101 à A120) */
export async function addLots(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageStock");
  const residenceId = Number(g(fd, "residenceId"));
  if (!residenceId) return { error: "Résidence requise." };
  const from = g(fd, "from"), to = g(fd, "to"), prefix = g(fd, "prefix");
  const numbers: string[] = [];
  if (to && /^\d+$/.test(from) && /^\d+$/.test(to)) {
    const a = Number(from), b = Number(to);
    if (b < a || b - a > 500) return { error: "Plage invalide (500 lots max)." };
    for (let n = a; n <= b; n++) numbers.push(prefix + String(n).padStart(from.length, "0"));
  } else if (from) numbers.push(prefix + from);
  else return { error: "Numéro de lot requis." };
  const base = {
    residenceId, building: g(fd, "building"), propertyType: g(fd, "propertyType") || "Appartement", typology: g(fd, "typology"),
    surface: g(fd, "surface").replace(",", ".") || null, floor: g(fd, "floor") ? Number(g(fd, "floor")) : null,
    bedrooms: g(fd, "bedrooms") ? Number(g(fd, "bedrooms")) : null, hasBalcony: fd.get("hasBalcony") === "on", orientation: g(fd, "orientation"),
    price: parseMoney(fd.get("price")) ?? 0,
  };
  const inserted = await db.insert(lots).values(numbers.map((numero) => ({ ...base, numero }))).onConflictDoNothing().returning({ id: lots.id });
  await audit(u.id, "create", "lot", null, `${inserted.length} lot(s) ajouté(s)`, { residenceId, numbers });
  for (const l of inserted) await notifyWaitlistForLot(l.id);
  refresh(residenceId);
  return { ok: `${inserted.length} lot(s) ajouté(s)${inserted.length < numbers.length ? ` — ${numbers.length - inserted.length} numéro(s) déjà existant(s) ignoré(s)` : ""}` };
}

export async function updateLot(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageStock");
  const [l] = await db.select().from(lots).where(eq(lots.id, id));
  if (!l) return { error: "Lot introuvable" };
  const status = (g(fd, "status") || l.status) as typeof l.status;
  if (status !== l.status && ["option", "reserve"].includes(l.status)) return { error: "Lot engagé : annulez l'option ou la réservation depuis Réservations." };
  if (status !== l.status && ["option", "reserve"].includes(status)) return { error: "Utilisez Réservations pour optionner ou réserver un lot." };
  if (status !== l.status && l.status === "vendu") return { error: "Lot vendu : gérez un désistement depuis le dossier de vente." };
  const price = parseMoney(fd.get("price")) ?? l.price;
  await db.update(lots).set({
    price, status, typology: g(fd, "typology") || l.typology, building: fd.has("building") ? g(fd, "building") : l.building,
    surface: g(fd, "surface").replace(",", ".") || l.surface, floor: g(fd, "floor") ? Number(g(fd, "floor")) : l.floor,
    orientation: fd.has("orientation") ? g(fd, "orientation") : l.orientation, notes: fd.has("notes") ? g(fd, "notes") : l.notes,
  }).where(eq(lots.id, id));
  if (price !== l.price) {
    await db.insert(priceHistory).values({ lotId: id, oldPrice: l.price, newPrice: price, reason: "Modification manuelle", userId: u.id });
    await audit(u.id, "price", "lot", id, `Prix du lot ${l.numero} : ${fmtDZD(l.price)} → ${fmtDZD(price)}`);
  }
  if (status === "libre" && l.status !== "libre") await notifyWaitlistForLot(id);
  refresh(l.residenceId);
  return { ok: "Lot mis à jour" };
}

export async function deleteLot(id: number) {
  const u = await requirePerm("manageStock");
  const [l] = await db.select().from(lots).where(eq(lots.id, id));
  if (!l || l.status !== "libre") throw new Error("Seul un lot libre peut être supprimé.");
  try { await db.delete(lots).where(eq(lots.id, id)); }
  catch { throw new Error("Ce lot a un historique de réservations : il ne peut pas être supprimé."); }
  await audit(u.id, "delete", "lot", id, `Suppression du lot ${l.numero}`);
  refresh(l.residenceId);
}

/** Révision de la grille de prix : +/- x % sur les lots libres (toute la résidence ou une typologie) */
export async function revisePrices(residenceId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageStock");
  const pctV = Number(g(fd, "pct").replace(",", "."));
  const typology = g(fd, "typology");
  const reason = g(fd, "reason") || "Révision de la grille de prix";
  if (!pctV || Math.abs(pctV) > 50) return { error: "Pourcentage invalide (entre -50 et 50)." };
  const target = await db.select().from(lots).where(and(eq(lots.residenceId, residenceId), eq(lots.status, "libre"), typology ? eq(lots.typology, typology) : undefined));
  if (!target.length) return { error: "Aucun lot libre concerné." };
  const round = (n: number) => Math.round(n / 10_000) * 10_000;
  await db.transaction(async (tx) => {
    for (const l of target) {
      const np = round(l.price * (1 + pctV / 100));
      await tx.update(lots).set({ price: np }).where(eq(lots.id, l.id));
      await tx.insert(priceHistory).values({ lotId: l.id, oldPrice: l.price, newPrice: np, reason, userId: u.id });
    }
  });
  await audit(u.id, "price", "residence", residenceId, `Révision des prix ${pctV > 0 ? "+" : ""}${pctV} % sur ${target.length} lot(s) libre(s)${typology ? ` (${typology})` : ""}`, { reason });
  refresh(residenceId);
  return { ok: `${target.length} prix révisé(s) (${pctV > 0 ? "+" : ""}${pctV} %)` };
}
