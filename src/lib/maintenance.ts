import "server-only";
import { and, eq, inArray, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { contacts, installments, lots, payments, reservations, residences, sales, tasks, tickets } from "@/db/schema";
import { todayStr } from "./dates";
import { fmtDateTime, fmtDZD, fullName } from "./format";
import { allocate } from "./sales";
import { expireOptions, idsByRoles, managersIds, notifyUsers } from "./services";
import { getSettings } from "./settings";

let lastRun = 0;

/**
 * Tâches automatiques (exécutées au plus toutes les 5 minutes à la navigation,
 * ou par un planificateur externe via GET /api/cron?key=CRON_SECRET) :
 * expiration des options, rappels avant expiration, SLA de premier contact,
 * échéances en retard, tickets SAV hors délai.
 */
export async function runMaintenance(force = false) {
  if (!force && Date.now() - lastRun < 5 * 60_000) return null;
  lastRun = Date.now();
  const { rules } = await getSettings();
  const report = { expired: 0, reminders: 0, sla: 0, overdue: 0, tickets: 0 };

  report.expired = await expireOptions();

  // Rappel avant expiration d'une option
  const soon = new Date(Date.now() + rules.optionReminderHours * 36e5);
  const expiring = await db.select({ r: reservations, c: contacts, lot: lots, res: residences.name }).from(reservations)
    .innerJoin(contacts, eq(contacts.id, reservations.contactId)).innerJoin(lots, eq(lots.id, reservations.lotId))
    .innerJoin(residences, eq(residences.id, lots.residenceId))
    .where(and(eq(reservations.status, "active"), eq(reservations.type, "option"), lt(reservations.expiresAt, soon), isNull(reservations.reminderSentAt)));
  for (const { r, c, lot, res } of expiring) {
    await notifyUsers([c.commercialId, r.createdById], "Option bientôt expirée", `${fullName(c)} · ${res}-${lot.typology}-${lot.numero}\nExpire le ${fmtDateTime(r.expiresAt)}`, `/fiche/${c.id}?tab=score`);
    await db.update(reservations).set({ reminderSentAt: new Date() }).where(eq(reservations.id, r.id));
    report.reminders++;
  }

  // Rappels programmés par les commerciaux (tâches arrivées à échéance) : notification unique au responsable de la tâche
  const due = await db.select({ t: tasks, c: contacts }).from(tasks).innerJoin(contacts, eq(contacts.id, tasks.contactId))
    .where(and(eq(tasks.done, false), isNull(tasks.notifiedAt), lt(tasks.dueAt, new Date()))).limit(300);
  for (const { t, c } of due) {
    if (t.assignedToId) await notifyUsers([t.assignedToId], t.kind === "appel" ? "Appel à passer" : "Rappel", `${t.title}\n${fullName(c)} · ${c.phone} · prévu le ${fmtDateTime(t.dueAt)}`, `/fiche/${c.id}?tab=taches`);
    await db.update(tasks).set({ notifiedAt: new Date() }).where(eq(tasks.id, t.id));
    report.reminders++;
  }

  // SLA de premier contact
  const limit = new Date(Date.now() - rules.slaFirstContactHours * 36e5);
  const late = await db.select().from(contacts).where(and(
    isNull(contacts.firstContactAt), isNull(contacts.slaNotifiedAt), isNull(contacts.archivedAt),
    inArray(contacts.stage, ["lead", "mql"]), lt(contacts.createdAt, limit),
  )).limit(200);
  if (late.length) {
    for (const c of late) {
      await notifyUsers([c.commercialId], "Lead à contacter (hors délai)", `${fullName(c)} · ${c.phone || c.email}\nAucun contact depuis plus de ${rules.slaFirstContactHours} h`, `/fiche/${c.id}`);
    }
    await notifyUsers(await managersIds(), "Leads hors délai de premier contact", `${late.length} lead(s) sans premier contact après ${rules.slaFirstContactHours} h`, `/?tab=sla`);
    await db.update(contacts).set({ slaNotifiedAt: new Date() }).where(inArray(contacts.id, late.map((c) => c.id)));
    report.sla = late.length;
  }

  // Échéances en retard (imputation des paiements tranche par tranche)
  const today = todayStr();
  const candidates = await db.select({ i: installments }).from(installments).innerJoin(sales, eq(sales.id, installments.saleId))
    .where(and(lt(installments.dueDate, today), isNull(installments.overdueNotifiedAt), ne(sales.status, "desiste")));
  const saleIds = [...new Set(candidates.map((x) => x.i.saleId))];
  if (saleIds.length) {
    const [allInst, allPays, saleRows] = await Promise.all([
      db.select().from(installments).where(inArray(installments.saleId, saleIds)),
      db.select().from(payments).where(inArray(payments.saleId, saleIds)),
      db.select({ s: sales, c: contacts }).from(sales).innerJoin(contacts, eq(contacts.id, sales.contactId)).where(inArray(sales.id, saleIds)),
    ]);
    const adv = await idsByRoles(["adv", "directeur"]);
    for (const { s, c } of saleRows) {
      const states = allocate(allInst.filter((i) => i.saleId === s.id), allPays.filter((p) => p.saleId === s.id), today);
      for (const st of states.filter((x) => x.state === "en_retard" && !x.overdueNotifiedAt)) {
        await notifyUsers([...adv, s.commercialId], "Échéance en retard", `${fullName(c)} · ${s.ref}\n${st.label} : ${fmtDZD(st.remaining)} restant dû`, `/ventes/${s.id}`);
        await db.update(installments).set({ overdueNotifiedAt: new Date() }).where(eq(installments.id, st.id));
        report.overdue++;
      }
    }
  }

  // Tickets SAV hors délai
  const lateTickets = await db.select().from(tickets).where(and(
    inArray(tickets.status, ["ouvert", "en_cours", "en_attente"]), lt(tickets.dueAt, new Date()), isNull(tickets.overdueNotifiedAt),
  ));
  if (lateTickets.length) {
    const savLeads = await idsByRoles(["sav", "directeur"]);
    for (const t of lateTickets) {
      await notifyUsers([t.assignedToId, ...savLeads], "Ticket SAV hors délai", `${t.ref} · ${t.title}`, `/sav/${t.id}`);
    }
    await db.update(tickets).set({ overdueNotifiedAt: new Date() }).where(inArray(tickets.id, lateTickets.map((t) => t.id)));
    report.tickets = lateTickets.length;
  }
  return report;
}
