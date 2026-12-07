"use server";
import { loadContactFor } from "@/lib/access";
import { str } from "@/lib/form";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { campaigns, partners, targets, templates, waitlist } from "@/db/schema";
import { requirePerm, requireUser } from "@/lib/auth";
import { parseMoney } from "@/lib/format";
import { audit, logEvent } from "@/lib/services";
import type { ActionState } from "./fiche";

const g = (fd: FormData, k: string) => str(fd.get(k)).trim();

export async function saveCampaign(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageCampaigns");
  const v = {
    name: g(fd, "name"), channel: g(fd, "channel"), residenceId: Number(g(fd, "residenceId")) || null,
    startDate: g(fd, "startDate") || null, endDate: g(fd, "endDate") || null, budget: parseMoney(fd.get("budget")) ?? 0,
    utm: g(fd, "utm").toLowerCase().replace(/[^a-z0-9_-]/g, "-"), status: ["planifiee", "active", "terminee"].includes(g(fd, "status")) ? g(fd, "status") : "active",
    notes: g(fd, "notes"),
  };
  if (!v.name) return { error: "Nom de campagne requis." };
  if (id) await db.update(campaigns).set(v).where(eq(campaigns.id, id));
  else await db.insert(campaigns).values(v);
  await audit(u.id, id ? "update" : "create", "campaign", id, `Campagne « ${v.name} » enregistrée`);
  revalidatePath("/campagnes");
  return { ok: "Campagne enregistrée" };
}

export async function savePartner(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageCampaigns");
  const v = {
    name: g(fd, "name"), kind: g(fd, "kind") || "particulier", phone: g(fd, "phone"), email: g(fd, "email"),
    commissionPct: String(Math.max(0, Math.min(20, Number(g(fd, "commissionPct").replace(",", ".")) || 0))), active: fd.get("active") !== "off", notes: g(fd, "notes"),
  };
  if (!v.name) return { error: "Nom requis." };
  if (id) await db.update(partners).set(v).where(eq(partners.id, id));
  else await db.insert(partners).values(v);
  await audit(u.id, id ? "update" : "create", "partner", id, `Apporteur « ${v.name} » enregistré`);
  revalidatePath("/campagnes");
  return { ok: "Apporteur enregistré" };
}

export async function saveTemplate(id: number | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageTemplates");
  const v = { name: g(fd, "name"), channel: ["whatsapp", "email", "sms"].includes(g(fd, "channel")) ? g(fd, "channel") : "whatsapp", subject: g(fd, "subject"), body: g(fd, "body"), active: fd.get("active") !== "off" };
  if (!v.name || !v.body) return { error: "Nom et texte requis." };
  if (id) await db.update(templates).set(v).where(eq(templates.id, id));
  else await db.insert(templates).values(v);
  await audit(u.id, id ? "update" : "create", "template", id, `Modèle « ${v.name} » enregistré`);
  revalidatePath("/modeles");
  return { ok: "Modèle enregistré" };
}
export async function deleteTemplate(id: number) {
  const u = await requirePerm("manageTemplates");
  await db.delete(templates).where(eq(templates.id, id));
  await audit(u.id, "delete", "template", id, "Modèle supprimé");
  revalidatePath("/modeles");
}

/** Objectifs mensuels (un formulaire par commercial) */
export async function saveTargets(userId: number, month: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requirePerm("manageTargets");
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "Mois invalide." };
  const v = { leads: Number(g(fd, "leads")) || 0, rdv: Number(g(fd, "rdv")) || 0, sales: Number(g(fd, "sales")) || 0, revenue: parseMoney(fd.get("revenue")) ?? 0 };
  await db.insert(targets).values({ userId, month, ...v }).onConflictDoUpdate({ target: [targets.userId, targets.month], set: v });
  await audit(u.id, "update", "target", userId, `Objectifs ${month} mis à jour`, v);
  revalidatePath("/objectifs");
  return { ok: "Objectifs enregistrés" };
}

export async function setWaitlistStatus(id: number, status: "active" | "satisfait" | "annule") {
  const u = await requireUser();
  if (!["active", "satisfait", "annule"].includes(status)) throw new Error("Statut inconnu");
  const [cur] = await db.select().from(waitlist).where(eq(waitlist.id, id));
  if (!cur) return;
  await loadContactFor(u, cur.contactId); // un commercial ne gère que les demandes de ses propres fiches
  const [w] = await db.update(waitlist).set({ status }).where(eq(waitlist.id, id)).returning();
  if (w) await logEvent(w.contactId, "waitlist", `Liste d'attente : ${status === "satisfait" ? "demande satisfaite" : status === "annule" ? "retiré" : "réactivé"}`, u.id);
  revalidatePath("/attente");
  if (w) revalidatePath(`/fiche/${w.contactId}`);
}
