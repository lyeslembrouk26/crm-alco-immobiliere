"use server";
import { str } from "@/lib/form";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  contacts, installments, lots, partners, payments, reservations, residencePhases, residences, sales, tickets, users,
} from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { PAYMENT_METHODS, SALE_STATUSES } from "@/lib/constants";
import { addDays, todayStr } from "@/lib/dates";
import { fmtDZD, fullName, parseMoney } from "@/lib/format";
import { nextRef } from "@/lib/refs";
import { allocate, saleTotals, splitAmounts } from "@/lib/sales";
import { audit, idsByRoles, logEvent, managersIds, notifyUsers, notifyWaitlistForLot, rescore } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import type { ActionState } from "./fiche";

const g = (fd: FormData, k: string) => str(fd.get(k)).trim();
const refresh = (saleId?: number, contactId?: number) => {
  revalidatePath("/ventes"); revalidatePath("/encaissements"); revalidatePath("/reservations"); revalidatePath("/stock"); revalidatePath("/direction");
  if (saleId) revalidatePath(`/ventes/${saleId}`);
  if (contactId) revalidatePath(`/fiche/${contactId}`);
};

/** Ouvre un dossier de vente depuis une réservation, ou en vente directe sur un lot libre */
export async function createSale(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageSales");
  const { rules, plan } = await getSettings();
  const reservationId = Number(g(fd, "reservationId")) || null;
  const contractDate = g(fd, "contractDate") || null;
  let saleId = 0, contactId = 0;
  try {
    const out = await db.transaction(async (tx) => {
      let contact: typeof contacts.$inferSelect, lotId: number, catalogPrice: number, discount: number;
      if (reservationId) {
        const [r] = await tx.select().from(reservations).where(eq(reservations.id, reservationId));
        if (!r || r.status !== "active") throw new Error("La réservation n'est plus active.");
        if (r.discountStatus === "en_attente") throw new Error("La remise de cette réservation attend la validation de la direction.");
        [contact] = await tx.select().from(contacts).where(eq(contacts.id, r.contactId));
        lotId = r.lotId; catalogPrice = r.catalogPrice; discount = r.discount;
        await tx.execute(sql`SELECT id FROM lots WHERE id = ${lotId} FOR UPDATE`);
        await tx.update(reservations).set({ status: "convertie" }).where(eq(reservations.id, r.id));
      } else {
        const cid = Number(g(fd, "contactId")); lotId = Number(g(fd, "lotId"));
        if (!cid || !lotId) throw new Error("Client et lot sont obligatoires.");
        [contact] = await tx.select().from(contacts).where(eq(contacts.id, cid));
        const locked = await tx.execute(sql`SELECT price, status FROM lots WHERE id = ${lotId} FOR UPDATE`);
        const lot = locked.rows[0] as { price: string; status: string } | undefined;
        if (!lot) throw new Error("Lot introuvable.");
        if (lot.status !== "libre") throw new Error("Ce lot n'est pas libre : passez par sa réservation.");
        catalogPrice = Number(lot.price); discount = parseMoney(fd.get("discount")) ?? 0;
        if (discount < 0 || discount >= catalogPrice) throw new Error("Remise invalide.");
      }
      if (!contact) throw new Error("Client introuvable.");
      const netPrice = catalogPrice - discount;
      const [lot] = await tx.select().from(lots).where(eq(lots.id, lotId));
      const [com] = contact.commercialId ? await tx.select().from(users).where(eq(users.id, contact.commercialId)) : [];
      const partnerId = Number(g(fd, "partnerId")) || contact.partnerId || null;
      const [partner] = partnerId ? await tx.select().from(partners).where(eq(partners.id, partnerId)) : [];
      const ref = await nextRef("VTE", tx);
      const [sale] = await tx.insert(sales).values({
        ref, contactId: contact.id, lotId, reservationId, catalogPrice, discount, netPrice,
        status: contractDate ? "signe" : "en_cours", contractDate, notary: g(fd, "notary"),
        financing: g(fd, "financing") || "autofinancement", bankName: g(fd, "bankName"), loanAmount: parseMoney(fd.get("loanAmount")),
        commercialId: contact.commercialId, partnerId: partner?.id ?? null,
        commissionPct: String(com?.commissionPct ?? rules.commissionPct), partnerCommissionPct: partner ? String(partner.commissionPct) : "0",
        notes: g(fd, "notes"), createdById: u.id,
      }).returning();
      // Échéancier : tranches de l'échéancier type ; les phases déjà atteintes sont immédiatement exigibles
      const reached = new Map((await tx.select().from(residencePhases).where(eq(residencePhases.residenceId, lot.residenceId))).map((p) => [p.phaseKey, p.reachedAt]));
      const amounts = splitAmounts(netPrice, plan.map((p) => p.pct));
      const base = contractDate ?? todayStr();
      await tx.insert(installments).values(plan.map((p, i) => {
        const reachedAt = p.phaseKey === "signature" ? base : reached.get(p.phaseKey) ?? null;
        const dueDate = reachedAt ? (p.phaseKey === "signature" ? base : addDays(reachedAt > base ? reachedAt : base, rules.fundsCallDays)) : null;
        return { saleId: sale.id, position: i + 1, label: p.label, phaseKey: p.phaseKey, pct: String(p.pct), amount: amounts[i], dueDate, calledAt: dueDate ? new Date() : null };
      }));
      await tx.update(lots).set({ status: "vendu" }).where(eq(lots.id, lotId));
      const clientRef = contact.clientRef ?? (await nextRef("CLI", tx));
      await tx.update(contacts).set({ stage: "client", isClient: true, clientRef, convertedAt: contact.convertedAt ?? new Date(), updatedAt: new Date() }).where(eq(contacts.id, contact.id));
      const [res] = await tx.select({ name: residences.name }).from(residences).where(eq(residences.id, lot.residenceId));
      return { sale, contact, lotRef: `${res?.name}-${lot.typology}-${lot.numero}` };
    });
    saleId = out.sale.id; contactId = out.contact.id;
    await logEvent(contactId, "sale", `Dossier de vente ${out.sale.ref} ouvert — ${out.lotRef} (${fmtDZD(out.sale.netPrice)})`, u.id, true);
    await audit(u.id, "create", "sale", saleId, `Vente ${out.sale.ref} — ${fullName(out.contact)}`);
    await notifyUsers([...(await managersIds()), out.contact.commercialId], "Nouvelle vente", `${fullName(out.contact)} · ${out.lotRef}\n${fmtDZD(out.sale.netPrice)}`, `/ventes/${saleId}`);
    await rescore(contactId);
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { error: err.code === "23505" ? "Ce lot est déjà vendu." : err.message ?? "Erreur" };
  }
  refresh(saleId, contactId);
  redirect(`/ventes/${saleId}`);
}

async function loadSale(id: number) {
  const [s] = await db.select().from(sales).where(eq(sales.id, id));
  if (!s) throw new Error("Vente introuvable");
  return s;
}

export async function updateSale(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageSales");
  const s = await loadSale(id);
  if (s.status === "desiste") return { error: "Dossier clôturé (désistement)." };
  const raw = g(fd, "status");
  if (!SALE_STATUSES.some((x) => x.key === raw) || raw === "desiste") return { error: "Statut invalide." };
  const status = raw as "en_cours" | "signe" | "acte" | "livre";
  const patch = {
    status, contractDate: g(fd, "contractDate") || null, deedDate: g(fd, "deedDate") || null, notary: g(fd, "notary"),
    financing: g(fd, "financing"), bankName: g(fd, "bankName"), loanAmount: parseMoney(fd.get("loanAmount")), notes: g(fd, "notes"),
    commissionPct: g(fd, "commissionPct") || s.commissionPct, partnerCommissionPct: g(fd, "partnerCommissionPct") || s.partnerCommissionPct,
    deliveredAt: status === "livre" ? (s.deliveredAt ?? todayStr()) : s.deliveredAt, updatedAt: new Date(),
  };
  await db.update(sales).set(patch).where(eq(sales.id, id));
  if (patch.contractDate && !s.contractDate) {
    // date de signature fixée : la 1re tranche devient exigible
    await db.update(installments).set({ dueDate: patch.contractDate, calledAt: new Date() }).where(and(eq(installments.saleId, id), eq(installments.phaseKey, "signature")));
  }
  if (status !== s.status) await logEvent(s.contactId, "sale", `${s.ref} : ${SALE_STATUSES.find((x) => x.key === s.status)?.label ?? s.status} → ${SALE_STATUSES.find((x) => x.key === status)?.label ?? status}`, u.id, true);
  await audit(u.id, "update", "sale", id, `Dossier ${s.ref} mis à jour`);
  refresh(id, s.contactId);
  return { ok: "Dossier enregistré" };
}

export async function recordPayment(saleId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("recordPayments");
  const s = await loadSale(saleId);
  if (s.status === "desiste") return { error: "Dossier clôturé (désistement)." };
  const amount = parseMoney(fd.get("amount")) ?? 0;
  const method = g(fd, "method") as (typeof PAYMENT_METHODS)[number]["key"];
  if (amount <= 0) return { error: "Montant invalide." };
  if (!PAYMENT_METHODS.some((m) => m.key === method)) return { error: "Mode de paiement invalide." };
  if (!g(fd, "paidAt")) return { error: "Date d'encaissement requise." };
  const [inst, pays] = await Promise.all([
    db.select().from(installments).where(eq(installments.saleId, saleId)),
    db.select().from(payments).where(eq(payments.saleId, saleId)),
  ]);
  const totals = saleTotals(allocate(inst, pays), s.netPrice);
  if (amount > totals.remaining) return { error: `Le montant dépasse le reste à payer (${fmtDZD(totals.remaining)}).` };
  const ref = await nextRef("ENC");
  const [p] = await db.insert(payments).values({
    ref, saleId, amount, paidAt: g(fd, "paidAt"), method, reference: g(fd, "reference"), bank: g(fd, "bank"), notes: g(fd, "notes"), createdById: u.id,
  }).returning();
  await logEvent(s.contactId, "payment", `Encaissement ${ref} : ${fmtDZD(amount)} (${PAYMENT_METHODS.find((m) => m.key === method)?.label ?? method})`, u.id, true);
  await audit(u.id, "create", "payment", p.id, `Encaissement ${ref} — ${fmtDZD(amount)} sur ${s.ref}`);
  refresh(saleId, s.contactId);
  return { ok: `${ref} enregistré — reçu disponible` };
}

export async function cancelPayment(paymentId: number, reason: string) {
  const u = await requirePerm("cancelPayments");
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p || p.cancelledAt) return;
  const s = await loadSale(p.saleId);
  await db.update(payments).set({ cancelledAt: new Date(), cancelReason: reason.slice(0, 300) }).where(eq(payments.id, paymentId));
  await logEvent(s.contactId, "payment", `Encaissement ${p.ref} annulé (${reason || "sans motif"})`, u.id, true);
  await audit(u.id, "cancel", "payment", p.id, `Annulation de l'encaissement ${p.ref} — ${fmtDZD(p.amount)}`, { reason });
  refresh(s.id, s.contactId);
}

export async function updateInstallment(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageSales");
  const [i] = await db.select().from(installments).where(eq(installments.id, id));
  if (!i) return { error: "Tranche introuvable" };
  const amount = parseMoney(fd.get("amount"));
  if (!amount || amount <= 0) return { error: "Montant invalide." };
  await db.update(installments).set({ label: g(fd, "label") || i.label, amount, dueDate: g(fd, "dueDate") || null, overdueNotifiedAt: null }).where(eq(installments.id, id));
  const s = await loadSale(i.saleId);
  await audit(u.id, "update", "installment", id, `${s.ref} : tranche « ${i.label} » modifiée (${fmtDZD(i.amount)} → ${fmtDZD(amount)})`);
  refresh(s.id, s.contactId);
  return { ok: "Tranche mise à jour" };
}

/** Appel de fonds individuel : la tranche devient exigible à J + délai paramétré */
export async function callInstallment(id: number) {
  const u = await requirePerm("manageSales");
  const { rules } = await getSettings();
  const [i] = await db.select().from(installments).where(eq(installments.id, id));
  if (!i) return;
  const s = await loadSale(i.saleId);
  await db.update(installments).set({ calledAt: new Date(), dueDate: i.dueDate ?? addDays(todayStr(), rules.fundsCallDays), overdueNotifiedAt: null }).where(eq(installments.id, id));
  await logEvent(s.contactId, "funds_call", `Appel de fonds : ${i.label} (${fmtDZD(i.amount)})`, u.id, true);
  refresh(s.id, s.contactId);
}

/** Livraison : remise des clés + réserves éventuelles (une réserve = un ticket SAV) */
export async function deliverSale(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageSales");
  const s = await loadSale(id);
  if (s.status === "desiste") return { error: "Dossier clôturé." };
  const deliveredAt = g(fd, "deliveredAt") || todayStr();
  const reserves = g(fd, "reserves").split("\n").map((x) => x.trim()).filter(Boolean);
  await db.update(sales).set({ status: "livre", deliveredAt, updatedAt: new Date() }).where(eq(sales.id, id));
  const savTeam = await idsByRoles(["sav"]);
  for (const r of reserves) {
    await db.insert(tickets).values({
      ref: await nextRef("SAV"), contactId: s.contactId, saleId: id, lotId: s.lotId, category: "Réserve à la livraison", priority: "normale",
      title: r.slice(0, 140), description: `Réserve émise à la remise des clés du ${deliveredAt}.`, assignedToId: savTeam[0] ?? null,
      dueAt: new Date(Date.now() + 30 * 864e5), createdById: u.id,
    });
  }
  await logEvent(s.contactId, "delivery", `Remise des clés le ${deliveredAt}${reserves.length ? ` — ${reserves.length} réserve(s) transmise(s) au SAV` : " — sans réserve"}`, u.id, true);
  if (reserves.length) await notifyUsers(savTeam, "Réserves à la livraison", `${s.ref} : ${reserves.length} réserve(s) à lever`, `/sav`);
  refresh(id, s.contactId); revalidatePath("/sav");
  return { ok: "Livraison enregistrée" };
}

/** Désistement : le lot redevient libre ; les sommes encaissées sont signalées pour remboursement */
export async function cancelSale(id: number, reason: string) {
  const u = await requirePerm("manageSales");
  const s = await loadSale(id);
  if (s.status === "desiste") return;
  const pays = await db.select().from(payments).where(eq(payments.saleId, id));
  const paid = pays.filter((p) => !p.cancelledAt).reduce((a, p) => a + p.amount, 0);
  await db.transaction(async (tx) => {
    await tx.update(sales).set({ status: "desiste", cancelledAt: new Date(), cancelReason: reason.slice(0, 300), updatedAt: new Date() }).where(eq(sales.id, id));
    await tx.update(lots).set({ status: "libre" }).where(eq(lots.id, s.lotId));
    await tx.update(contacts).set({ stage: "perdu", isClient: false, lostReason: "Désistement", updatedAt: new Date() }).where(eq(contacts.id, s.contactId));
  });
  await logEvent(s.contactId, "sale", `Désistement sur ${s.ref} (${reason || "sans motif"})${paid ? ` — ${fmtDZD(paid)} encaissés à rembourser` : ""}`, u.id, true);
  await audit(u.id, "cancel", "sale", id, `Désistement ${s.ref}`, { reason, paid });
  await notifyUsers([...(await managersIds()), ...(await idsByRoles(["adv"]))], "Désistement", `${s.ref}${paid ? ` — remboursement de ${fmtDZD(paid)} à traiter` : ""}`, `/ventes/${id}`);
  await notifyWaitlistForLot(s.lotId);
  refresh(id, s.contactId);
}

/** Phases atteintes d'une résidence : appel de fonds groupé sur toutes les ventes concernées */
export async function callFundsForPhase(residenceId: number, phaseKey: string) {
  const u = await requirePerm("managePhases");
  const { rules, phases } = await getSettings();
  const rows = await db.select({ i: installments, s: sales, c: contacts }).from(installments)
    .innerJoin(sales, eq(sales.id, installments.saleId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(contacts, eq(contacts.id, sales.contactId))
    .where(and(eq(lots.residenceId, residenceId), eq(installments.phaseKey, phaseKey), inArray(sales.status, ["en_cours", "signe", "acte", "livre"])));
  const due = addDays(todayStr(), rules.fundsCallDays);
  const label = phases.find((p) => p.key === phaseKey)?.label ?? phaseKey;
  for (const { i, c } of rows.filter((r) => !r.i.calledAt)) {
    await db.update(installments).set({ calledAt: new Date(), dueDate: due, overdueNotifiedAt: null }).where(eq(installments.id, i.id));
    await logEvent(c.id, "funds_call", `Appel de fonds « ${label} » : ${fmtDZD(i.amount)} à régler avant le ${due}`, u.id, true);
  }
  return rows.filter((r) => !r.i.calledAt).length;
}
