import "server-only";
import { and, asc, count, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activities, appointments, auditLogs, campaigns, contacts, documents, events, lots, notifications, partners, projects,
  referentials, reservations, residences, salesCenters, scoreHistory, users, visits, waitlist,
} from "@/db/schema";
import { CONTACT_ACTIVITIES, DEFAULT_REFERENTIALS } from "./constants";
import { fmtDZD, fullName, normPhone } from "./format";
import { nextRef } from "./refs";
import { computeScore } from "./scoring";
import { getSettings } from "./settings";
import { computeVerdicts } from "./stock";

type Tx = Pick<typeof db, "insert" | "update" | "select" | "execute">;

export async function logEvent(contactId: number, kind: string, label: string, userId?: number | null, important = false, details?: Record<string, unknown>) {
  await db.insert(events).values({ contactId, kind, label, userId: userId ?? null, important, details });
}

/** Journal d'audit des actions hors fiche */
export async function audit(userId: number | null, action: string, entity: string, entityId: number | null, label: string, details?: Record<string, unknown>) {
  await db.insert(auditLogs).values({ userId, action, entity, entityId, label, details });
}

/** Met à jour la dernière interaction ; la première interaction sortante fixe le délai de premier contact */
export async function touch(contactId: number, activityType?: string) {
  const now = new Date();
  await db.update(contacts).set({ lastInteractionAt: now, updatedAt: now }).where(eq(contacts.id, contactId));
  if (activityType && CONTACT_ACTIVITIES.includes(activityType)) {
    await db.update(contacts).set({ firstContactAt: now }).where(and(eq(contacts.id, contactId), isNull(contacts.firstContactAt)));
  }
}

export async function notifyUsers(userIds: (number | null | undefined)[], title: string, body: string, link = "") {
  const ids = [...new Set(userIds.filter((x): x is number => !!x))];
  if (!ids.length) return;
  await db.insert(notifications).values(ids.map((userId) => ({ userId, title, body, link })));
}
export async function idsByRoles(roles: string[]) {
  const rows = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.active, true), inArray(users.role, roles as (typeof users.$inferSelect.role)[])));
  return rows.map((r) => r.id);
}
export const managersIds = () => idsByRoles(["admin", "directeur", "marketing"]);

/** Référentiels actifs, regroupés par type (valeurs par défaut si la table est vide) */
export async function getReferentials() {
  const rows = await db.select().from(referentials).where(eq(referentials.active, true)).orderBy(asc(referentials.sortOrder), asc(referentials.label));
  const out: Record<string, string[]> = {};
  for (const k of Object.keys(DEFAULT_REFERENTIALS)) out[k] = [];
  for (const r of rows) (out[r.kind] ??= []).push(r.label);
  for (const k of Object.keys(DEFAULT_REFERENTIALS)) if (!out[k].length) out[k] = DEFAULT_REFERENTIALS[k];
  return out;
}

export async function getLookups() {
  const [refs, res, coms, centers, camps, parts, team] = await Promise.all([
    getReferentials(),
    db.select().from(residences).where(eq(residences.active, true)).orderBy(asc(residences.name)),
    // commerciaux, plus les responsables qui suivent eux-mêmes un portefeuille (ex. responsable commerciale, direction)
    db.select({ id: users.id, name: users.name }).from(users)
      .where(and(eq(users.active, true), or(eq(users.role, "commercial"), sql`exists (select 1 from contacts c where c.commercial_id = ${users.id})`))).orderBy(asc(users.name)),
    db.select().from(salesCenters).where(eq(salesCenters.active, true)).orderBy(asc(salesCenters.name)),
    db.select({ id: campaigns.id, name: campaigns.name, channel: campaigns.channel, status: campaigns.status }).from(campaigns).orderBy(asc(campaigns.name)),
    db.select({ id: partners.id, name: partners.name, commissionPct: partners.commissionPct }).from(partners).where(eq(partners.active, true)).orderBy(asc(partners.name)),
    db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
  ]);
  return { refs, residences: res, commercials: coms, salesCenters: centers, campaigns: camps, partners: parts, team };
}

/**
 * Affectation automatique d'un nouveau lead :
 * commerciaux actifs, disponibles et couvrant la résidence (ou toutes) ;
 * mode « charge » = le moins chargé, mode « tour » = tour de rôle.
 */
export async function autoAssign(residenceId?: number | null): Promise<number | null> {
  const { rules } = await getSettings();
  const pool = await db.select().from(users).where(and(eq(users.role, "commercial"), eq(users.active, true), eq(users.available, true)));
  let candidates = pool.filter((u) => !u.residenceIds?.length || (residenceId != null && u.residenceIds.includes(residenceId)));
  if (!candidates.length) candidates = pool;
  if (!candidates.length) return null;
  let chosen = candidates[0];
  if (rules.assignmentMode === "tour") {
    chosen = [...candidates].sort((a, b) => (a.lastAssignedAt?.getTime() ?? 0) - (b.lastAssignedAt?.getTime() ?? 0) || a.id - b.id)[0];
  } else {
    const loads = await db.select({ id: contacts.commercialId, n: count() }).from(contacts)
      .where(and(inArray(contacts.commercialId, candidates.map((c) => c.id)), sql`${contacts.stage} NOT IN ('client','perdu')`, isNull(contacts.archivedAt)))
      .groupBy(contacts.commercialId);
    const load = new Map(loads.map((l) => [l.id, Number(l.n)]));
    chosen = [...candidates].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.id - b.id)[0];
  }
  await db.update(users).set({ lastAssignedAt: new Date() }).where(eq(users.id, chosen.id));
  return chosen.id;
}

export async function findDuplicate(phone?: string, email?: string, excludeId?: number) {
  const p = normPhone(phone);
  const e = (email ?? "").trim().toLowerCase();
  const conds = [];
  if (p.length >= 9) conds.push(eq(contacts.phoneNorm, p));
  if (e) conds.push(eq(sql`lower(${contacts.email})`, e));
  if (!conds.length) return null;
  const rows = await db.select({ id: contacts.id, ref: contacts.ref, lastName: contacts.lastName, firstName: contacts.firstName })
    .from(contacts).where(or(...conds)).limit(3);
  return rows.find((r) => r.id !== excludeId) ?? null;
}

export type NewContactInput = {
  lastName: string; firstName?: string; civility?: string; phone?: string; email?: string;
  residenceId?: number | null; budget?: number | null; propertyType?: string; typology?: string;
  location?: string; source?: string; commercialId?: number | null; origin?: "manuel" | "site" | "import";
  campaignId?: number | null; partnerId?: number | null;
  histRef?: string; histClientType?: string; histSituation?: string; histIncome?: string; histCommune?: string; histCommercial?: string;
  address?: string; activity?: string; persona?: string; note?: string; stage?: string;
  consentWhatsapp?: boolean; consentEmail?: boolean; consentSms?: boolean;
};

export async function createContact(input: NewContactInput, byUserId: number | null) {
  const commercialId = input.commercialId || (await autoAssign(input.residenceId));
  const ref = await nextRef("LEAD");
  const consent = !!(input.consentWhatsapp || input.consentEmail || input.consentSms);
  const [c] = await db.insert(contacts).values({
    ref,
    civility: input.civility ?? "",
    lastName: input.lastName.trim(),
    firstName: (input.firstName ?? "").trim(),
    phone: (input.phone ?? "").trim(),
    phoneNorm: normPhone(input.phone),
    email: (input.email ?? "").trim(),
    address: input.address ?? "",
    activity: input.activity ?? "",
    persona: input.persona ?? "",
    source: input.source ?? "",
    campaignId: input.campaignId ?? null,
    partnerId: input.partnerId ?? null,
    origin: input.origin ?? "manuel",
    commercialId,
    budget: input.budget ?? null,
    residenceId: input.residenceId ?? null,
    stage: (input.stage as typeof contacts.$inferInsert.stage) ?? "lead",
    consentWhatsapp: !!input.consentWhatsapp, consentEmail: !!input.consentEmail, consentSms: !!input.consentSms,
    consentAt: consent ? new Date() : null,
    histRef: input.histRef ?? "", histClientType: input.histClientType ?? "", histSituation: input.histSituation ?? "",
    histIncome: input.histIncome ?? "", histCommune: input.histCommune ?? "", histCommercial: input.histCommercial ?? "",
    createdById: byUserId,
    lastInteractionAt: new Date(),
  }).returning();
  await db.insert(projects).values({
    contactId: c.id, isPrimary: true, propertyType: input.propertyType ?? "", residenceId: input.residenceId ?? null,
    typology: input.typology ?? "", location: input.location ?? "", budget: input.budget ?? null,
  });
  const originLabel = input.origin === "site" ? "depuis le site web" : input.origin === "import" ? "par import Excel" : "manuellement";
  await logEvent(c.id, "creation", `Fiche créée ${originLabel}`, byUserId, true);
  if (input.note) await db.insert(activities).values({ contactId: c.id, type: "note", content: input.note, userId: byUserId });
  if (commercialId) await logEvent(c.id, "assign", "Commercial attribué" + (input.commercialId ? "" : " (affectation automatique)"), byUserId, true, { commercialId });
  const score = await rescore(c.id);
  return { contact: c, score };
}

/** Recalcule le score d'une fiche et l'historise */
export async function rescore(contactId: number) {
  const [c] = await db.select().from(contacts).where(eq(contacts.id, contactId));
  if (!c) return null;
  const since = new Date(Date.now() - 30 * 864e5);
  const [[proj], allLots, allRes, docs, [{ n: acts }], [{ n: nv }], [{ n: nr }]] = await Promise.all([
    db.select().from(projects).where(and(eq(projects.contactId, contactId), eq(projects.isPrimary, true))).limit(1),
    db.select().from(lots),
    db.select().from(residences),
    db.select({ category: documents.category }).from(documents).where(eq(documents.contactId, contactId)),
    db.select({ n: count() }).from(activities).where(and(eq(activities.contactId, contactId), gte(activities.createdAt, since))),
    db.select({ n: count() }).from(visits).where(eq(visits.contactId, contactId)),
    db.select({ n: count() }).from(appointments).where(and(eq(appointments.contactId, contactId), inArray(appointments.status, ["planifie", "honore"]))),
  ]);
  const verdicts = computeVerdicts(proj, allLots, allRes);
  const r = computeScore({
    contact: c, verdicts, docCategories: docs.map((d) => d.category),
    activities30d: Number(acts), hasVisit: Number(nv) > 0, hasRdv: Number(nr) > 0,
  });
  await db.update(contacts).set({
    score: r.score, scoreLevel: r.level, priority: r.priority, scoredAt: new Date(),
    webLabel: c.origin === "site" ? r.qualification : c.webLabel,
  }).where(eq(contacts.id, contactId));
  await db.insert(scoreHistory).values({
    contactId, score: r.score, level: r.level, breakdown: r.breakdown, penalty: r.penalty, rules: r.rules, qualification: r.qualification,
  });
  return r;
}

/** Un lot redevient libre : on prévient les personnes en liste d'attente correspondantes */
export async function notifyWaitlistForLot(lotId: number) {
  const [row] = await db.select({ l: lots, res: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.id, lotId));
  if (!row || row.l.status !== "libre") return 0;
  const { l, res } = row;
  const matches = await db.select({ w: waitlist, c: contacts }).from(waitlist).innerJoin(contacts, eq(contacts.id, waitlist.contactId))
    .where(and(
      inArray(waitlist.status, ["active", "notifie"]),
      or(isNull(waitlist.residenceId), eq(waitlist.residenceId, l.residenceId)),
      or(eq(waitlist.typology, ""), eq(waitlist.typology, l.typology)),
      or(isNull(waitlist.budgetMax), gte(waitlist.budgetMax, l.price)),
    ));
  if (!matches.length) return 0;
  const lotRef = `${res}-${l.typology}-${l.numero}`;
  const managers = await managersIds();
  for (const { w, c } of matches) {
    await db.update(waitlist).set({ status: "notifie", notifiedAt: new Date() }).where(eq(waitlist.id, w.id));
    await logEvent(c.id, "waitlist", `Lot ${lotRef} disponible (liste d'attente)`, null, true);
    await notifyUsers([c.commercialId], "Lot disponible pour votre client", `${fullName(c)} attend ce bien\n${lotRef} · ${fmtDZD(l.price)}`, `/fiche/${c.id}`);
  }
  await notifyUsers(managers, "Lot libéré : liste d'attente", `${lotRef} — ${matches.length} personne(s) en attente`, `/attente`);
  return matches.length;
}

/** Les options bloquantes expirent seules : le lot est libéré et la liste d'attente prévenue */
export async function expireOptions() {
  const expired = await db.update(reservations).set({ status: "expiree" })
    .where(and(eq(reservations.status, "active"), eq(reservations.type, "option"), lt(reservations.expiresAt, new Date())))
    .returning({ lotId: reservations.lotId, contactId: reservations.contactId, ref: reservations.ref });
  for (const e of expired) {
    await db.update(lots).set({ status: "libre" }).where(and(eq(lots.id, e.lotId), eq(lots.status, "option")));
    await logEvent(e.contactId, "reservation", `Option ${e.ref} expirée — lot libéré`, null, true);
    await notifyWaitlistForLot(e.lotId);
  }
  return expired.length;
}

export type { Tx };
