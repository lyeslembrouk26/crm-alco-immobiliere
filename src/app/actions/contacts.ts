"use server";
import { str } from "@/lib/form";
import { unlink } from "fs/promises";
import path from "path";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  activities, appointments, contacts, documents, events, projects, reservations, sales, scoreHistory, tasks, tickets, users, visits, waitlist,
} from "@/db/schema";
import { loadContactFor, uploadDir } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { STAGES, stageOf, type Stage } from "@/lib/constants";
import { fullName, parseMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { nextRef } from "@/lib/refs";
import { audit, createContact, findDuplicate, logEvent, managersIds, notifyUsers, rescore } from "@/lib/services";
import type { ActionState } from "./fiche";

function revalidateAll(id?: number) {
  revalidatePath("/prospects"); revalidatePath("/clients"); revalidatePath("/pipeline"); revalidatePath("/");
  if (id) revalidatePath(`/fiche/${id}`);
}

export type CreateState = { error?: string; duplicate?: { id: number; ref: string; name: string }; ok?: boolean; id?: number } | null;

export async function createProspect(_: CreateState, fd: FormData): Promise<CreateState> {
  const u = await requireUser();
  const g = (k: string) => str(fd.get(k)).trim();
  if (!g("lastName") || !g("phone") || !g("residenceId")) return { error: "Nom, téléphone et résidence souhaitée sont obligatoires." };
  const dup = await findDuplicate(g("phone"), g("email"));
  if (dup) return { error: "Doublon détecté : ce téléphone ou cet email existe déjà.", duplicate: { id: dup.id, ref: dup.ref, name: fullName(dup) } };
  const commercialId = u.role === "commercial" ? u.id : g("commercialId") ? Number(g("commercialId")) : null;
  const { contact, score } = await createContact({
    civility: g("civility"), lastName: g("lastName"), firstName: g("firstName"), phone: g("phone"), email: g("email"),
    residenceId: Number(g("residenceId")), budget: parseMoney(fd.get("budget")), propertyType: g("propertyType"),
    typology: g("typology"), source: g("source"), commercialId, origin: "manuel",
    campaignId: g("campaignId") ? Number(g("campaignId")) : null, partnerId: g("partnerId") ? Number(g("partnerId")) : null,
    consentWhatsapp: fd.get("consentWhatsapp") === "on", consentEmail: fd.get("consentEmail") === "on", consentSms: fd.get("consentSms") === "on",
    note: g("note") || undefined,
  }, u.id);
  if (contact.commercialId && contact.commercialId !== u.id) {
    await notifyUsers([contact.commercialId], "Nouveau prospect attribué", `${fullName(contact)} · ${contact.phone}\nScore ${score?.score ?? 0} pts`, `/fiche/${contact.id}`);
  }
  revalidateAll();
  return { ok: true, id: contact.id };
}

export async function setStage(id: number, stage: Stage, lostReason?: string) {
  const u = await requireUser();
  if (!STAGES.some((x) => x.key === stage)) throw new Error("Étape inconnue");
  const c = await loadContactFor(u, id);
  if (c.stage === stage) return;
  const patch: Partial<typeof contacts.$inferInsert> = { stage, updatedAt: new Date(), lastInteractionAt: new Date() };
  if (stage === "client" && !c.isClient) {
    patch.isClient = true; patch.convertedAt = new Date(); patch.clientRef = c.clientRef ?? (await nextRef("CLI"));
  }
  if (stage === "perdu") patch.lostReason = lostReason ?? c.lostReason;
  await db.update(contacts).set(patch).where(eq(contacts.id, id));
  await logEvent(id, "stage", `Étape : ${stageOf(c.stage).label} → ${stageOf(stage).label}${stage === "perdu" && lostReason ? ` (${lostReason})` : ""}`, u.id, true, { from: c.stage, to: stage });
  await rescore(id);
  revalidateAll(id);
}

export async function setCommercial(id: number, commercialId: number | null) {
  const u = await requireUser();
  if (!can(u, "assignContacts")) throw new Error("Seul un responsable peut réattribuer une fiche");
  const c = await loadContactFor(u, id);
  await db.update(contacts).set({ commercialId, updatedAt: new Date() }).where(eq(contacts.id, id));
  const [com] = commercialId ? await db.select({ name: users.name }).from(users).where(eq(users.id, commercialId)) : [];
  await logEvent(id, "assign", `Commercial : ${com?.name ?? "non attribué"}`, u.id, true, { from: c.commercialId, to: commercialId });
  if (commercialId && commercialId !== u.id) await notifyUsers([commercialId], "Fiche réattribuée", `${fullName(c)} vous a été attribué(e)`, `/fiche/${id}`);
  revalidateAll(id);
}

export async function convertToClient(id: number) {
  const u = await requireUser();
  const c = await loadContactFor(u, id);
  const clientRef = c.clientRef ?? (await nextRef("CLI"));
  await db.update(contacts).set({ isClient: true, clientRef, convertedAt: new Date(), stage: "client", updatedAt: new Date() }).where(eq(contacts.id, id));
  await logEvent(id, "conversion", `Converti en client (${clientRef})`, u.id, true);
  await notifyUsers(await managersIds(), "Nouveau client", `${fullName(c)} est passé client (${clientRef})`, `/fiche/${id}`);
  await rescore(id);
  revalidateAll(id);
}

export async function revertToLead(id: number) {
  const u = await requireUser();
  await loadContactFor(u, id);
  await db.update(contacts).set({ isClient: false, stage: "opportunite", updatedAt: new Date() }).where(eq(contacts.id, id));
  await logEvent(id, "conversion", "Correction : client repassé en lead", u.id, true);
  await rescore(id);
  revalidateAll(id);
}

export async function setArchived(id: number, archived: boolean) {
  const u = await requireUser();
  await loadContactFor(u, id);
  await db.update(contacts).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(contacts.id, id));
  await logEvent(id, "archive", archived ? "Fiche archivée" : "Fiche restaurée", u.id, true);
  revalidateAll(id);
}

/** Actions groupées depuis les listes (réattribution, étape, archivage) */
export async function bulkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const ids = fd.getAll("ids").map(Number).filter(Boolean);
  const action = str(fd.get("bulk"));
  const value = str(fd.get("value"));
  if (!ids.length) return { error: "Sélectionnez au moins une fiche." };
  if (!action) return { error: "Choisissez une action." };
  let done = 0;
  for (const id of ids) {
    try {
      if (action === "assign") { await setCommercial(id, value ? Number(value) : null); done++; }
      else if (action === "stage") { if (!value) return { error: "Choisissez l'étape." }; await setStage(id, value as Stage); done++; }
      else if (action === "archive") { await setArchived(id, true); done++; }
      else if (action === "unarchive") { await setArchived(id, false); done++; }
    } catch (e) { return { error: (e as Error).message }; }
  }
  await audit(u.id, "bulk", "contact", null, `Action groupée « ${action} » sur ${done} fiche(s)`, { ids, value });
  revalidateAll();
  return { ok: `${done} fiche(s) mise(s) à jour` };
}

/** Fusionne la fiche « remove » dans la fiche « keep » (historique, documents, tâches, ventes…) */
export async function mergeContacts(keepId: number, removeId: number) {
  const u = await requireUser();
  if (!can(u, "mergeContacts")) throw new Error("Fusion réservée aux responsables");
  if (keepId === removeId) throw new Error("Impossible de fusionner une fiche avec elle-même");
  const keep = await loadContactFor(u, keepId);
  const rem = await loadContactFor(u, removeId);
  await db.transaction(async (tx) => {
    for (const t of [projects, activities, visits, documents, tasks, appointments, events, scoreHistory, reservations, sales, tickets, waitlist]) {
      await tx.update(t).set({ contactId: keepId }).where(eq(t.contactId, removeId));
    }
    const projs = await tx.select({ id: projects.id, isPrimary: projects.isPrimary }).from(projects).where(eq(projects.contactId, keepId));
    const primary = projs.find((p) => p.isPrimary) ?? projs[0];
    const others = projs.filter((p) => p.id !== primary?.id).map((p) => p.id);
    if (others.length) await tx.update(projects).set({ isPrimary: false }).where(inArray(projects.id, others));
    const fill: Partial<typeof contacts.$inferInsert> = {};
    for (const k of ["email", "phone2", "address", "activity", "persona", "familySituation", "idNumber", "birthPlace", "nationality"] as const) {
      if (!keep[k] && rem[k]) (fill as Record<string, unknown>)[k] = rem[k];
    }
    if (!keep.phone2 && rem.phone && rem.phone !== keep.phone) fill.phone2 = rem.phone;
    if (Object.keys(fill).length) await tx.update(contacts).set(fill).where(eq(contacts.id, keepId));
    await tx.delete(contacts).where(eq(contacts.id, removeId));
  });
  await logEvent(keepId, "merge", `Fiche ${rem.ref} (${fullName(rem)}) fusionnée dans cette fiche`, u.id, true);
  await audit(u.id, "merge", "contact", keepId, `Fusion de ${rem.ref} dans ${keep.ref}`);
  await rescore(keepId);
  revalidateAll(keepId);
}

/** Droit à l'effacement (loi 18-07) : anonymise la fiche et supprime ses pièces */
export async function anonymizeContact(id: number) {
  const u = await requireUser();
  if (!can(u, "anonymize")) throw new Error("Réservé à l'administrateur");
  const c = await loadContactFor(u, id);
  const [hasSale] = await db.select({ id: sales.id }).from(sales).where(and(eq(sales.contactId, id), inArray(sales.status, ["en_cours", "signe", "acte", "livre"])));
  if (hasSale) throw new Error("Ce client a une vente active : les données contractuelles doivent être conservées.");
  const docs = await db.delete(documents).where(eq(documents.contactId, id)).returning();
  for (const d of docs) await unlink(path.join(uploadDir(), d.storedName)).catch(() => {});
  await db.update(contacts).set({
    lastName: "ANONYMISÉ", firstName: "", civility: "", phone: "", phoneNorm: "", phone2: "", email: "", address: "", activity: "", employer: "",
    birthDate: null, birthPlace: "", idNumber: "", histIncome: "", monthlyIncome: null, consentWhatsapp: false, consentEmail: false, consentSms: false,
    archivedAt: new Date(), updatedAt: new Date(),
  }).where(eq(contacts.id, id));
  await db.update(activities).set({ content: "[contenu supprimé]" }).where(eq(activities.contactId, id));
  await audit(u.id, "anonymize", "contact", id, `Anonymisation de la fiche ${c.ref} (droit à l'effacement)`);
  revalidateAll(id);
}
