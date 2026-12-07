"use server";
import { str } from "@/lib/form";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { contacts, ticketComments, tickets } from "@/db/schema";
import { loadContactFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@/lib/constants";
import { fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { nextRef } from "@/lib/refs";
import { idsByRoles, logEvent, notifyUsers } from "@/lib/services";
import type { ActionState } from "./fiche";

const g = (fd: FormData, k: string) => str(fd.get(k)).trim();

export async function createTicket(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  if (u.role === "hotesse") return { error: "Action non autorisée." };
  const contactId = Number(g(fd, "contactId"));
  if (!contactId || !g(fd, "title")) return { error: "Client et objet sont obligatoires." };
  const c = await loadContactFor(u, contactId);
  const priority = (TICKET_PRIORITIES.find((p) => p.key === g(fd, "priority")) ?? TICKET_PRIORITIES[1]);
  const savTeam = await idsByRoles(["sav"]);
  const assignedToId = Number(g(fd, "assignedToId")) || savTeam[0] || null;
  const ref = await nextRef("SAV");
  const [t] = await db.insert(tickets).values({
    ref, contactId, saleId: Number(g(fd, "saleId")) || null, lotId: Number(g(fd, "lotId")) || null, category: g(fd, "category") || "Réclamation",
    priority: priority.key, title: g(fd, "title").slice(0, 160), description: g(fd, "description"), assignedToId,
    dueAt: new Date(Date.now() + priority.hours * 36e5), createdById: u.id,
  }).returning();
  await logEvent(contactId, "sav", `Ticket SAV ${ref} ouvert : ${t.title}`, u.id, true);
  await notifyUsers([assignedToId, ...(priority.key === "urgente" ? await idsByRoles(["directeur"]) : [])], "Nouveau ticket SAV", `${ref} · ${fullName(c)}\n${t.title}`, `/sav/${t.id}`);
  revalidatePath("/sav"); revalidatePath(`/fiche/${contactId}`);
  return { ok: `${ref} créé` };
}

export async function updateTicket(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const [t] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!t) return { error: "Ticket introuvable" };
  if (!can(u, "manageTickets") && t.assignedToId !== u.id) return { error: "Seuls le SAV et la personne assignée peuvent modifier ce ticket." };
  const status = (TICKET_STATUSES.find((s) => s.key === g(fd, "status"))?.key ?? t.status);
  const priority = (TICKET_PRIORITIES.find((s) => s.key === g(fd, "priority"))?.key ?? t.priority);
  const assignedToId = fd.has("assignedToId") ? Number(g(fd, "assignedToId")) || null : t.assignedToId;
  await db.update(tickets).set({
    status, priority, assignedToId, category: g(fd, "category") || t.category,
    resolvedAt: ["resolu", "clos"].includes(status) ? (t.resolvedAt ?? new Date()) : null, updatedAt: new Date(),
  }).where(eq(tickets.id, id));
  const changes: string[] = [];
  if (status !== t.status) changes.push(`statut ${TICKET_STATUSES.find((s) => s.key === status)?.label ?? status}`);
  if (priority !== t.priority) changes.push(`priorité ${priority}`);
  if (assignedToId !== t.assignedToId) changes.push("réaffectation");
  if (changes.length) {
    await db.insert(ticketComments).values({ ticketId: id, userId: u.id, content: `— ${changes.join(", ")}` });
    await logEvent(t.contactId, "sav", `${t.ref} : ${changes.join(", ")}`, u.id, status === "resolu");
    if (assignedToId !== t.assignedToId) await notifyUsers([assignedToId], "Ticket SAV assigné", `${t.ref} · ${t.title}`, `/sav/${id}`);
    if (status === "resolu") {
      const [c] = await db.select().from(contacts).where(eq(contacts.id, t.contactId));
      await notifyUsers([t.createdById, c?.commercialId], "Ticket SAV résolu", `${t.ref} · ${t.title}`, `/sav/${id}`);
    }
  }
  revalidatePath("/sav"); revalidatePath(`/sav/${id}`); revalidatePath(`/fiche/${t.contactId}`);
  return { ok: "Ticket mis à jour" };
}

export async function addTicketComment(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const content = g(fd, "content");
  if (!content) return { error: "Message vide." };
  const [t] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!t) return { error: "Ticket introuvable" };
  await db.insert(ticketComments).values({ ticketId: id, userId: u.id, content });
  await db.update(tickets).set({ updatedAt: new Date(), status: t.status === "ouvert" && can(u, "manageTickets") ? "en_cours" : t.status }).where(eq(tickets.id, id));
  if (t.assignedToId && t.assignedToId !== u.id) await notifyUsers([t.assignedToId], "Nouveau message SAV", `${t.ref} : ${content.slice(0, 80)}`, `/sav/${id}`);
  revalidatePath(`/sav/${id}`);
  return { ok: "Message ajouté" };
}
