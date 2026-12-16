"use server";
import { extFor, str } from "@/lib/form";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { activities, appointments, contacts, documents, projects, salesCenters, tasks, users, visits, waitlist } from "@/db/schema";
import { loadContactFor, uploadDir } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { activityLabel, DOC_CATEGORIES } from "@/lib/constants";
import { zoned } from "@/lib/dates";
import { fmtDateTime, fullName, normPhone, parseMoney } from "@/lib/format";
import { sendWelcomeMail } from "@/lib/mail";
import { findDuplicate, logEvent, notifyWaitlistForLot, rescore, touch } from "@/lib/services";
import { lots } from "@/db/schema";

const g = (fd: FormData, k: string) => str(fd.get(k)).trim();
const intOrNull = (v: string) => (v ? Number(v) : null);
const done = (id: number) => revalidatePath(`/fiche/${id}`);
export type ActionState = { error?: string; ok?: string } | null;

async function guard(id: number) {
  const u = await requireUser();
  const c = await loadContactFor(u, id);
  return { u, c };
}

/* ───────────── Profil / Identité / Intention / Suivi / Consentements ───────────── */
export async function saveProfile(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u, c } = await guard(id);
  if (!g(fd, "lastName")) return { error: "Le nom est obligatoire." };
  const dup = await findDuplicate(g(fd, "phone"), g(fd, "email"), id);
  if (dup) return { error: `Doublon : ce téléphone/email appartient à ${fullName(dup)} (${dup.ref}).` };
  const consentW = fd.get("consentWhatsapp") === "on", consentE = fd.get("consentEmail") === "on", consentS = fd.get("consentSms") === "on";
  const consentChanged = consentW !== c.consentWhatsapp || consentE !== c.consentEmail || consentS !== c.consentSms;
  const patch = {
    civility: g(fd, "civility"), lastName: g(fd, "lastName"), firstName: g(fd, "firstName"), phone: g(fd, "phone"), phoneNorm: normPhone(g(fd, "phone")),
    phone2: g(fd, "phone2"), email: g(fd, "email"), address: g(fd, "address"), activity: g(fd, "activity"), employer: g(fd, "employer"),
    persona: g(fd, "persona"), familySituation: g(fd, "familySituation"), status: g(fd, "status") || "Actif",
    birthDate: g(fd, "birthDate") || null, birthPlace: g(fd, "birthPlace"), nationality: g(fd, "nationality"), idNumber: g(fd, "idNumber"),
    purchaseHorizon: g(fd, "purchaseHorizon"), financing: g(fd, "financing") || "inconnu", monthlyIncome: parseMoney(fd.get("monthlyIncome")),
    source: g(fd, "source"), temperature: (g(fd, "temperature") || "froid") as "froid" | "moyen" | "chaud",
    campaignId: intOrNull(g(fd, "campaignId")), partnerId: intOrNull(g(fd, "partnerId")), lostReason: g(fd, "lostReason"),
    consentWhatsapp: consentW, consentEmail: consentE, consentSms: consentS, ...(consentChanged ? { consentAt: new Date() } : {}),
    updatedAt: new Date(),
  };
  await db.update(contacts).set(patch).where(eq(contacts.id, id));
  const skip = ["updatedAt", "phoneNorm", "consentAt"];
  const changed = Object.entries(patch).filter(([k, v]) => !skip.includes(k) && (c as Record<string, unknown>)[k] !== v).map(([k]) => k);
  if (changed.length) await logEvent(id, "update", `Fiche modifiée (${changed.join(", ")})`, u.id, changed.some((k) => ["temperature", "financing", "purchaseHorizon", "campaignId", "partnerId"].includes(k)));
  if (consentChanged) await logEvent(id, "consent", `Consentements : WhatsApp ${consentW ? "oui" : "non"}, Email ${consentE ? "oui" : "non"}, SMS ${consentS ? "oui" : "non"}`, u.id, true);
  await rescore(id);
  done(id);
  return { ok: "Fiche enregistrée" };
}

/* ───────────── Projets immobiliers (besoins) ───────────── */
export async function saveProject(contactId: number, projectId: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const values = {
    propertyType: g(fd, "propertyType"), residenceId: intOrNull(g(fd, "residenceId")), typology: g(fd, "typology"),
    location: g(fd, "location"), budget: parseMoney(fd.get("budget")), surfaceMin: intOrNull(g(fd, "surfaceMin")),
    floor: g(fd, "floor"), bedrooms: intOrNull(g(fd, "bedrooms")), balcony: fd.get("balcony") === "on", otherCriteria: g(fd, "otherCriteria"),
  };
  let pid = projectId;
  if (pid) await db.update(projects).set(values).where(and(eq(projects.id, pid), eq(projects.contactId, contactId)));
  else {
    const existing = await db.select({ id: projects.id }).from(projects).where(eq(projects.contactId, contactId));
    const [p] = await db.insert(projects).values({ ...values, contactId, isPrimary: existing.length === 0 }).returning();
    pid = p.id;
  }
  const [p] = await db.select().from(projects).where(eq(projects.id, pid));
  if (p.isPrimary) await db.update(contacts).set({ budget: p.budget, residenceId: p.residenceId, updatedAt: new Date() }).where(eq(contacts.id, contactId));
  await logEvent(contactId, "project", projectId ? "Projet immobilier mis à jour" : "Nouveau projet immobilier ajouté", u.id);
  await rescore(contactId);
  done(contactId);
  return { ok: "Projet enregistré" };
}

export async function setPrimaryProject(contactId: number, projectId: number) {
  await guard(contactId);
  await db.update(projects).set({ isPrimary: false }).where(eq(projects.contactId, contactId));
  const [p] = await db.update(projects).set({ isPrimary: true }).where(and(eq(projects.id, projectId), eq(projects.contactId, contactId))).returning();
  if (p) await db.update(contacts).set({ budget: p.budget, residenceId: p.residenceId }).where(eq(contacts.id, contactId));
  await rescore(contactId);
  done(contactId);
}

export async function deleteProject(contactId: number, projectId: number) {
  await guard(contactId);
  const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.contactId, contactId)));
  if (!p || p.isPrimary) return;
  await db.delete(projects).where(eq(projects.id, projectId));
  done(contactId);
}

/* ───────────── Activités & notes ───────────── */
export async function addActivity(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const type = g(fd, "type") as typeof activities.$inferInsert.type;
  const content = g(fd, "content");
  if (!content) return { error: "Le contenu de la note est vide." };
  await db.insert(activities).values({ contactId, type, content, userId: u.id });
  await logEvent(contactId, "activity", `${activityLabel(type)} : ${content.slice(0, 80)}`, u.id);
  await touch(contactId, type);
  await rescore(contactId);
  done(contactId);
  return { ok: "Activité ajoutée" };
}

/** Action rapide tracée (Appeler, WhatsApp, Email, SMS, message à partir d'un modèle) */
export async function quickLog(contactId: number, type: "appel" | "whatsapp" | "email" | "sms", content: string) {
  const { u } = await guard(contactId);
  if (!["appel", "whatsapp", "email", "sms"].includes(type) || typeof content !== "string") throw new Error("Saisie invalide");
  await db.insert(activities).values({ contactId, type, content: content.slice(0, 4000), userId: u.id });
  await logEvent(contactId, "activity", `${activityLabel(type)} : ${content.slice(0, 80)}`, u.id);
  await touch(contactId, type);
  await rescore(contactId);
  done(contactId);
}

export async function logPositionSent(contactId: number, salesCenterId: number) {
  const { u } = await guard(contactId);
  const [sc] = await db.select().from(salesCenters).where(eq(salesCenters.id, salesCenterId));
  if (!sc) return;
  await db.insert(activities).values({ contactId, type: "position", content: `Position du ${sc.name} envoyée par WhatsApp`, userId: u.id });
  await logEvent(contactId, "activity", `Position ${sc.name} envoyée par WhatsApp`, u.id);
  await touch(contactId, "position");
  done(contactId);
}

/** Trace la remise d'une proposition commerciale (le document s'ouvre ensuite à l'impression) */
export async function logProposal(contactId: number, label: string) {
  const { u } = await guard(contactId);
  await db.insert(activities).values({ contactId, type: "proposition", content: label, userId: u.id });
  await logEvent(contactId, "proposal", `Proposition commerciale : ${label}`, u.id, true);
  await touch(contactId, "proposition");
  await rescore(contactId);
  done(contactId);
}

/* ───────────── Accueil du visiteur ───────────── */
export async function visitStep(contactId: number, step: "arrival" | "taken" | "departure", salesCenterId: number | null) {
  const { u } = await guard(contactId);
  if (!["arrival", "taken", "departure"].includes(step)) throw new Error("Étape de visite inconnue");
  if (salesCenterId !== null && !Number.isSafeInteger(salesCenterId)) salesCenterId = null;
  const now = new Date();
  const [open] = await db.select().from(visits).where(and(eq(visits.contactId, contactId), isNull(visits.departureAt))).limit(1);
  if (step === "arrival") {
    if (open) throw new Error("Une visite est déjà en cours pour ce visiteur");
    await db.insert(visits).values({ contactId, salesCenterId, hostessId: u.id, arrivalAt: now });
    await logEvent(contactId, "visit", "Accueil : arrivée du visiteur", u.id, true);
  } else {
    if (!open) throw new Error("Aucune visite en cours : enregistrez d'abord l'arrivée");
    if (step === "taken") {
      await db.update(visits).set({ takenAt: now }).where(eq(visits.id, open.id));
      await logEvent(contactId, "visit", "Accueil : prise en charge par un commercial", u.id);
    } else {
      await db.update(visits).set({ departureAt: now, takenAt: open.takenAt ?? now }).where(eq(visits.id, open.id));
      await logEvent(contactId, "visit", "Accueil : départ du visiteur", u.id);
    }
  }
  await touch(contactId, "rdv");
  await rescore(contactId);
  done(contactId);
  revalidatePath("/");
}

export async function correctVisit(contactId: number, visitId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const d = (k: string) => (g(fd, k) ? zoned(g(fd, k).slice(0, 10), g(fd, k).slice(11, 16)) : null);
  const arrivalAt = d("arrivalAt");
  if (!arrivalAt) return { error: "Heure d'arrivée requise" };
  await db.update(visits).set({ arrivalAt, takenAt: d("takenAt"), departureAt: d("departureAt") }).where(and(eq(visits.id, visitId), eq(visits.contactId, contactId)));
  await logEvent(contactId, "visit", "Horaires de visite corrigés", u.id);
  done(contactId); revalidatePath("/");
  return { ok: "Horaires corrigés" };
}

/* ───────────── Documents ───────────── */
const MAX = 5 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/jpeg", "image/png"];

export async function uploadDocuments(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const category = g(fd, "category") as (typeof DOC_CATEGORIES)[number]["key"];
  if (!DOC_CATEGORIES.some((d) => d.key === category)) return { error: "Catégorie inconnue." };
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Aucun fichier sélectionné." };
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  if (files.reduce((a, f) => a + f.size, 0) > 9 * 1024 * 1024) return { error: "Envoi trop lourd (9 Mo max par envoi) : transmettez les fichiers en plusieurs fois." };
  for (const f of files) {
    if (!ALLOWED.includes(f.type)) return { error: `${f.name} : format refusé (PDF, JPG ou PNG uniquement).` };
    if (f.size > MAX) return { error: `${f.name} : dépasse 5 Mo.` };
  }
  for (const f of files) {
    const storedName = `${randomUUID()}${extFor(f.type)}`;
    await writeFile(path.join(dir, storedName), Buffer.from(await f.arrayBuffer()));
    await db.insert(documents).values({ contactId, category, filename: f.name.slice(0, 200), storedName, mime: f.type, size: f.size, uploadedById: u.id });
    await logEvent(contactId, "document", `Document ajouté : ${f.name}`, u.id);
  }
  await rescore(contactId);
  done(contactId);
  return { ok: `${files.length} document(s) ajouté(s)` };
}

export async function deleteDocument(contactId: number, docId: number) {
  const { u } = await guard(contactId);
  const [d] = await db.delete(documents).where(and(eq(documents.id, docId), eq(documents.contactId, contactId))).returning();
  if (d) {
    await unlink(path.join(uploadDir(), d.storedName)).catch(() => {});
    await logEvent(contactId, "document", `Document supprimé : ${d.filename}`, u.id);
  }
  await rescore(contactId);
  done(contactId);
}

/* ───────────── Tâches & relances ───────────── */
export async function addTask(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u, c } = await guard(contactId);
  if (!g(fd, "title") || !g(fd, "date")) return { error: "Titre et date requis." };
  const dueAt = zoned(g(fd, "date"), g(fd, "time") || "09:00");
  const kind = ["rappel", "appel", "relance", "autre"].includes(g(fd, "kind")) ? g(fd, "kind") : "relance";
  const forId = Number(g(fd, "assignedToId")) || 0;
  const assignee = forId && forId !== c.commercialId && forId !== u.id && !can(u, "assignContacts") ? null : forId || c.commercialId || u.id;
  if (!assignee) return { error: "Vous ne pouvez programmer un rappel que pour vous-même ou le commercial du prospect." };
  if (forId && !(await db.select({ id: users.id }).from(users).where(and(eq(users.id, forId), eq(users.active, true)))).length) return { error: "Destinataire du rappel introuvable." };
  await db.insert(tasks).values({ contactId, title: g(fd, "title"), kind, dueAt, assignedToId: assignee });
  await logEvent(contactId, "task", `Tâche planifiée : ${g(fd, "title")} (${fmtDateTime(dueAt)})`, u.id);
  done(contactId); revalidatePath("/"); revalidatePath("/agenda");
  return { ok: "Tâche créée" };
}
export async function toggleTask(contactId: number, taskId: number, value: boolean) {
  const { u } = await guard(contactId);
  const [t] = await db.update(tasks).set({ done: value }).where(and(eq(tasks.id, taskId), eq(tasks.contactId, contactId))).returning();
  if (t && value) await logEvent(contactId, "task", `Tâche terminée : ${t.title}`, u.id);
  if (value) await touch(contactId, t?.kind === "appel" ? "appel" : undefined);
  done(contactId); revalidatePath("/"); revalidatePath("/agenda");
}

/* ───────────── RDV ───────────── */
export async function addAppointment(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u, c } = await guard(contactId);
  if (!g(fd, "date")) return { error: "Date requise." };
  const scheduledAt = zoned(g(fd, "date"), g(fd, "time") || "10:00");
  await db.insert(appointments).values({ contactId, scheduledAt, salesCenterId: intOrNull(g(fd, "salesCenterId")), notes: g(fd, "notes"), userId: c.commercialId ?? u.id });
  await logEvent(contactId, "rdv", `RDV planifié le ${fmtDateTime(scheduledAt)}`, u.id, true);
  await touch(contactId, "rdv");
  await rescore(contactId);
  done(contactId); revalidatePath("/"); revalidatePath("/agenda");
  return { ok: "RDV planifié" };
}
export async function setAppointmentStatus(contactId: number, id: number, status: "planifie" | "honore" | "annule") {
  const { u } = await guard(contactId);
  if (!["planifie", "honore", "annule"].includes(status)) throw new Error("Statut inconnu");
  await db.update(appointments).set({ status }).where(and(eq(appointments.id, id), eq(appointments.contactId, contactId)));
  await logEvent(contactId, "rdv", `RDV ${status === "honore" ? "honoré" : status === "annule" ? "annulé" : "replanifié"}`, u.id);
  await rescore(contactId);
  done(contactId); revalidatePath("/"); revalidatePath("/agenda");
}

/* ───────────── Liste d'attente ───────────── */
export async function addToWaitlist(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const residenceId = intOrNull(g(fd, "residenceId"));
  const typology = g(fd, "typology");
  await db.insert(waitlist).values({ contactId, residenceId, typology, budgetMax: parseMoney(fd.get("budgetMax")), notes: g(fd, "notes"), createdById: u.id });
  await logEvent(contactId, "waitlist", `Ajouté en liste d'attente${typology ? ` (${typology})` : ""}`, u.id, true);
  // un lot correspond déjà ? on prévient tout de suite
  const free = await db.select({ id: lots.id }).from(lots).where(and(eq(lots.status, "libre"), residenceId ? eq(lots.residenceId, residenceId) : undefined, typology ? eq(lots.typology, typology) : undefined)).limit(1);
  if (free[0]) await notifyWaitlistForLot(free[0].id);
  done(contactId); revalidatePath("/attente");
  return { ok: free[0] ? "Ajouté — un lot correspondant est déjà disponible, le commercial est prévenu" : "Ajouté en liste d'attente" };
}

/* ───────────── Score ───────────── */
export async function setCustomBonus(contactId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { u } = await guard(contactId);
  const bonus = Math.max(0, Math.min(5, Number(g(fd, "bonus")) || 0));
  await db.update(contacts).set({ customBonus: bonus }).where(eq(contacts.id, contactId));
  await logEvent(contactId, "score", `Bonus sur mesure fixé à ${bonus} pts`, u.id);
  await rescore(contactId);
  done(contactId);
  return { ok: "Score recalculé" };
}
export async function recomputeScore(contactId: number) {
  await guard(contactId);
  await rescore(contactId);
  done(contactId);
}

/* ───────────── Mail de bienvenue ───────────── */
export async function welcomeMail(contactId: number): Promise<ActionState> {
  const { u, c } = await guard(contactId);
  if (!c.email) return { error: "Aucun email sur cette fiche." };
  try {
    await sendWelcomeMail(c);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await db.update(contacts).set({ welcomeMailSentAt: new Date() }).where(eq(contacts.id, contactId));
  await db.insert(activities).values({ contactId, type: "email", content: "Mail de bienvenue envoyé", userId: u.id });
  await logEvent(contactId, "email", "Mail de bienvenue envoyé", u.id);
  await touch(contactId, "email");
  done(contactId); revalidatePath("/prospects");
  return { ok: "Mail de bienvenue envoyé" };
}

/** Note libre tracée depuis un outil (simulation de financement…) */
export async function logNote(contactId: number, content: string) {
  const { u } = await guard(contactId);
  if (!content.trim()) return;
  await db.insert(activities).values({ contactId, type: "note", content: content.slice(0, 4000), userId: u.id });
  await logEvent(contactId, "activity", `Note : ${content.slice(0, 80)}`, u.id);
  done(contactId);
}
