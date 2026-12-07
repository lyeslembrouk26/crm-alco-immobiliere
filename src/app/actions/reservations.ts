"use server";
import { str } from "@/lib/form";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { contacts, lots, reservations, residences } from "@/db/schema";
import { loadContactFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { STAGE_ORDER, stageOf } from "@/lib/constants";
import { fmtDZD, fullName, parseMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { nextRef } from "@/lib/refs";
import { expireOptions, idsByRoles, logEvent, managersIds, notifyUsers, notifyWaitlistForLot, rescore } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import type { ActionState } from "./fiche";

const refresh = (contactId?: number) => {
  revalidatePath("/reservations"); revalidatePath("/pipeline"); revalidatePath("/stock"); revalidatePath("/programmes"); revalidatePath("/");
  if (contactId) revalidatePath(`/fiche/${contactId}`);
};

/**
 * Pose une option (durée paramétrable) ou une réservation contractuelle.
 * Double protection : verrou FOR UPDATE sur le lot + index unique partiel
 * « un seul engagement actif par lot » au niveau de PostgreSQL.
 * Une remise au-delà du seuil paramétré part en validation direction.
 */
export async function createReservation(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  if (!can(u, "reserve")) return { error: "Votre profil ne permet pas de réserver." };
  const { rules } = await getSettings();
  const contactId = Number(fd.get("contactId"));
  const lotId = Number(fd.get("lotId"));
  const type = fd.get("type") === "reservation" ? "reservation" : "option";
  const discount = parseMoney(fd.get("discount")) ?? 0;
  const notes = str(fd.get("notes")).trim();
  if (!contactId || !lotId) return { error: "Prospect et lot sont obligatoires." };
  let contact;
  try { contact = await loadContactFor(u, contactId); } catch (e) { return { error: (e as Error).message }; }
  await expireOptions();

  try {
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`SELECT id, price, status, numero, typology, residence_id FROM lots WHERE id = ${lotId} FOR UPDATE`);
      const lot = locked.rows[0] as { id: number; price: string; status: string; numero: string; typology: string; residence_id: number } | undefined;
      if (!lot) throw new Error("Lot introuvable.");
      if (lot.status !== "libre") throw new Error("Ce lot n'est plus disponible (déjà optionné, réservé ou vendu).");
      const price = Number(lot.price);
      if (discount < 0 || discount >= price) throw new Error("Remise invalide.");
      const needsApproval = discount > 0 && (discount / price) * 100 > rules.discountApprovalPct && !can(u, "approveDiscount");
      const ref = await nextRef("RSV", tx);
      const expiresAt = type === "option" ? new Date(Date.now() + rules.optionDays * 864e5) : null;
      const [r] = await tx.insert(reservations).values({
        ref, contactId, lotId, type, catalogPrice: price, discount, netPrice: price - discount, expiresAt, createdById: u.id, notes,
        discountStatus: discount === 0 ? "aucune" : needsApproval ? "en_attente" : "approuvee",
        approvedById: discount > 0 && !needsApproval ? u.id : null, approvedAt: discount > 0 && !needsApproval ? new Date() : null,
      }).returning();
      await tx.update(lots).set({ status: type === "option" ? "option" : "reserve" }).where(eq(lots.id, lotId));
      const [res] = await tx.select({ name: residences.name }).from(residences).where(eq(residences.id, lot.residence_id));
      return { r, needsApproval, lotRef: `${res?.name ?? "Lot"}-${lot.typology}-${lot.numero}` };
    });

    const label = type === "option" ? `Option bloquante ${rules.optionDays} jours` : "Réservation contractuelle";
    await logEvent(contactId, "reservation", `${label} ${result.r.ref} — ${result.lotRef} (${fmtDZD(result.r.netPrice)})`, u.id, true);
    if (STAGE_ORDER.indexOf(contact.stage) < STAGE_ORDER.indexOf("reservataire")) {
      await db.update(contacts).set({ stage: "reservataire", updatedAt: new Date(), lastInteractionAt: new Date() }).where(eq(contacts.id, contactId));
      await logEvent(contactId, "stage", `Étape : ${stageOf(contact.stage).label} → Réservataire`, u.id, true);
    }
    await notifyUsers(await managersIds(), type === "option" ? "Nouvelle option" : "Nouvelle réservation", `${fullName(contact)} · ${result.lotRef}\n${fmtDZD(result.r.netPrice)}`, `/reservations`);
    if (result.needsApproval) {
      await notifyUsers(await idsByRoles(["directeur", "admin"]), "Remise à valider", `${result.r.ref} · ${fullName(contact)}\nRemise ${fmtDZD(discount)} (${((discount / result.r.catalogPrice) * 100).toFixed(1)} %)`, `/reservations?tab=remises`);
    }
    await rescore(contactId);
    refresh(contactId);
    return { ok: `${result.r.ref} enregistrée${result.needsApproval ? " — remise soumise à validation de la direction" : ""}` };
  } catch (e) {
    const msg = e as { code?: string; message?: string };
    if (msg.code === "23505") return { error: "Double réservation bloquée : ce lot vient d'être engagé par un autre commercial." };
    return { error: msg.message ?? "Erreur" };
  }
}

async function loadActive(id: number) {
  const [r] = await db.select().from(reservations).where(and(eq(reservations.id, id), eq(reservations.status, "active")));
  if (!r) throw new Error("Réservation introuvable ou déjà clôturée");
  return r;
}

export async function cancelReservation(id: number) {
  const u = await requireUser();
  if (!can(u, "reserve")) throw new Error("Action non autorisée");
  const r = await loadActive(id);
  await loadContactFor(u, r.contactId);
  await db.transaction(async (tx) => {
    await tx.update(reservations).set({ status: "annulee", cancelledAt: new Date() }).where(eq(reservations.id, id));
    await tx.update(lots).set({ status: "libre" }).where(eq(lots.id, r.lotId));
  });
  await logEvent(r.contactId, "reservation", `${r.ref} annulée — lot libéré`, u.id, true);
  await notifyWaitlistForLot(r.lotId);
  refresh(r.contactId);
}

/** Transforme une option active en réservation contractuelle (le lot reste bloqué) */
export async function confirmOption(id: number) {
  const u = await requireUser();
  if (!can(u, "reserve")) throw new Error("Action non autorisée");
  const r = await loadActive(id);
  if (r.type !== "option") return;
  await loadContactFor(u, r.contactId);
  await db.update(reservations).set({ type: "reservation", expiresAt: null }).where(eq(reservations.id, id));
  await db.update(lots).set({ status: "reserve" }).where(eq(lots.id, r.lotId));
  await logEvent(r.contactId, "reservation", `${r.ref} : option confirmée en réservation contractuelle`, u.id, true);
  refresh(r.contactId);
}

/** Prolonge une option (direction / ADV) */
export async function extendOption(id: number, days: number) {
  const u = await requireUser();
  if (!can(u, "extendOption")) throw new Error("Prolongation réservée à la direction et à l'ADV");
  const r = await loadActive(id);
  if (r.type !== "option" || !r.expiresAt) return;
  if (!Number.isFinite(days)) throw new Error("Durée invalide");
  const d = Math.max(1, Math.min(30, Math.round(days)));
  const expiresAt = new Date(r.expiresAt.getTime() + d * 864e5);
  await db.update(reservations).set({ expiresAt, reminderSentAt: null }).where(eq(reservations.id, id));
  await logEvent(r.contactId, "reservation", `${r.ref} : option prolongée de ${d} jour(s)`, u.id, true);
  refresh(r.contactId);
}

export async function decideDiscount(id: number, approve: boolean) {
  const u = await requireUser();
  if (!can(u, "approveDiscount")) throw new Error("Validation réservée à la direction");
  const r = await loadActive(id);
  if (r.discountStatus !== "en_attente") return;
  if (approve) {
    await db.update(reservations).set({ discountStatus: "approuvee", approvedById: u.id, approvedAt: new Date() }).where(eq(reservations.id, id));
  } else {
    await db.update(reservations).set({ discountStatus: "refusee", discount: 0, netPrice: r.catalogPrice, approvedById: u.id, approvedAt: new Date() }).where(eq(reservations.id, id));
  }
  await logEvent(r.contactId, "discount", `${r.ref} : remise de ${fmtDZD(r.discount)} ${approve ? "validée" : "refusée — prix catalogue rétabli"} par la direction`, u.id, true);
  const [c] = await db.select().from(contacts).where(eq(contacts.id, r.contactId));
  await notifyUsers([r.createdById, c?.commercialId], approve ? "Remise validée" : "Remise refusée", `${r.ref} · ${c ? fullName(c) : ""}`, `/fiche/${r.contactId}?tab=score`);
  refresh(r.contactId);
}
