import { oneOf } from "@/lib/params";
import Link from "next/link";
import { aliasedTable, and, desc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, residences, tickets, users } from "@/db/schema";
import { createTicket } from "@/app/actions/sav";
import { requireUser } from "@/lib/auth";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@/lib/constants";
import { monthStr } from "@/lib/dates";
import { fmtDate, fmtHours, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getReferentials } from "@/lib/services";
import { Empty, Kpi, PageHeader, TicketPriorityBadge, TicketStatusBadge } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { ModalButton } from "@/components/reservation-actions";

export const metadata = { title: "SAV & réclamations" };

export default async function SavPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  if (u.role === "hotesse") return <div className="card p-10 text-center">Accès réservé.</div>;
  const p = await searchParams;
  const who = aliasedTable(users, "who");
  const w: (SQL | undefined)[] = [];
  const view = p.view ?? "open";
  if (view === "open") w.push(inArray(tickets.status, ["ouvert", "en_cours", "en_attente"]));
  if (view === "closed") w.push(inArray(tickets.status, ["resolu", "clos"]));
  if (view === "mine") w.push(eq(tickets.assignedToId, u.id));
  if (p.category) w.push(eq(tickets.category, p.category));
  const priority = oneOf(p.priority, TICKET_PRIORITIES.map((x) => x.key));
  if (priority) w.push(eq(tickets.priority, priority));
  if (!can(u, "manageTickets") && !can(u, "seeAllContacts")) w.push(or(eq(contacts.commercialId, u.id), eq(tickets.createdById, u.id), eq(tickets.assignedToId, u.id)));
  const [rows, all, refs, buyers, team] = await Promise.all([
    db.select({ t: tickets, c: contacts, who: who.name, lot: lots.numero, res: residences.name }).from(tickets).innerJoin(contacts, eq(contacts.id, tickets.contactId))
      .leftJoin(who, eq(who.id, tickets.assignedToId)).leftJoin(lots, eq(lots.id, tickets.lotId)).leftJoin(residences, eq(residences.id, lots.residenceId))
      .where(and(...w)).orderBy(desc(tickets.createdAt)).limit(500),
    db.select({ status: tickets.status, dueAt: tickets.dueAt, createdAt: tickets.createdAt, resolvedAt: tickets.resolvedAt }).from(tickets),
    getReferentials(),
    db.select().from(contacts).where(and(isNull(contacts.archivedAt), eq(contacts.isClient, true))).orderBy(contacts.lastName).limit(3000),
    db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(and(eq(users.active, true), inArray(users.role, ["sav", "adv", "directeur", "admin"]))),
  ]);
  const open = all.filter((x) => ["ouvert", "en_cours", "en_attente"].includes(x.status));
  const late = open.filter((x) => x.dueAt && x.dueAt < new Date());
  const resolvedMonth = all.filter((x) => x.resolvedAt && x.resolvedAt.toISOString().startsWith(monthStr()));
  const resolved = all.filter((x) => x.resolvedAt);
  const avgH = resolved.length ? resolved.reduce((a, x) => a + (x.resolvedAt!.getTime() - x.createdAt.getTime()) / 36e5, 0) / resolved.length : null;
  return (
    <>
      <PageHeader eyebrow="Après-vente" title="SAV & réclamations" sub="Réclamations, réserves à la livraison et demandes des acquéreurs, avec délais de traitement">
        <ModalButton label="+ Nouveau ticket" title="Nouveau ticket SAV" wide>
          <ActionForm action={createTicket} className="grid gap-3 sm:grid-cols-2" submit="Créer">
            <div className="sm:col-span-2"><label className="label">Client *</label><select name="contactId" className="input" required><option value="">Choisir…</option>{buyers.map((c) => <option key={c.id} value={c.id}>{fullName(c)} — {c.clientRef}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label">Objet *</label><input name="title" className="input" required /></div>
            <div><label className="label">Catégorie</label><select name="category" className="input">{refs.sav_categorie.map((x) => <option key={x}>{x}</option>)}</select></div>
            <div><label className="label">Priorité</label><select name="priority" defaultValue="normale" className="input">{TICKET_PRIORITIES.map((x) => <option key={x.key} value={x.key}>{x.label} (délai {fmtHours(x.hours)})</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label">Assigner à</label><select name="assignedToId" className="input"><option value="">Équipe SAV (automatique)</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label">Description</label><textarea name="description" rows={3} className="input" /></div>
          </ActionForm>
        </ModalButton>
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Kpi label="Tickets ouverts" value={open.length} />
        <Kpi label="Hors délai" value={late.length} tone={late.length ? "bad" : undefined} />
        <Kpi label="Résolus ce mois" value={resolvedMonth.length} />
        <Kpi label="Délai moyen de résolution" value={fmtHours(avgH)} />
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex gap-1">{[["open", "En cours"], ["mine", "Mes tickets"], ["closed", "Résolus / clos"], ["all", "Tous"]].map(([k, l]) => <Link key={k} href={`?view=${k}`} className={`tab ${view === k ? "tab-active" : ""}`}>{l}</Link>)}</div>
        <form className="mb-2 flex gap-2"><input type="hidden" name="view" value={view} />
          <select name="category" defaultValue={p.category ?? ""} className="input !w-auto !py-1.5"><option value="">Catégorie</option>{refs.sav_categorie.map((x) => <option key={x}>{x}</option>)}</select>
          <select name="priority" defaultValue={p.priority ?? ""} className="input !w-auto !py-1.5"><option value="">Priorité</option>{TICKET_PRIORITIES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
          <button className="btn-secondary !py-1.5">Filtrer</button></form>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1000px] text-[13px]">
          <thead><tr>{["Réf.", "Objet", "Client", "Lot", "Catégorie", "Priorité", "Statut", "Assigné", "Échéance", "Ouvert le"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ t, c, who: wn, lot, res }) => {
            const isLate = t.dueAt && t.dueAt < new Date() && !["resolu", "clos"].includes(t.status);
            return (
              <tr key={t.id} className="hover:bg-cream/60">
                <td className="td"><Link href={`/sav/${t.id}`} className="ref hover:underline">{t.ref}</Link></td>
                <td className="td"><Link href={`/sav/${t.id}`} className="font-semibold hover:text-brand">{t.title}</Link></td>
                <td className="td"><Link href={`/fiche/${c.id}?tab=sav`} className="hover:text-brand">{fullName(c)}</Link></td>
                <td className="td font-mono text-xs">{lot ? [res, lot].filter(Boolean).join("-") : "—"}</td><td className="td">{t.category}</td>
                <td className="td"><TicketPriorityBadge p={t.priority} /></td><td className="td"><TicketStatusBadge s={t.status} /></td><td className="td">{wn ?? "—"}</td>
                <td className={`td ${isLate ? "font-semibold text-bad" : ""}`}>{fmtDate(t.dueAt)}{isLate && <div className="text-[10px]">hors délai</div>}</td><td className="td">{fmtDate(t.createdAt)}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {rows.length === 0 && <Empty>Aucun ticket.</Empty>}
      </div>
      <p className="mt-3 text-xs text-muted">Délais cibles : {TICKET_PRIORITIES.map((x) => `${x.label} ${fmtHours(x.hours)}`).join(" · ")}. Statuts : {TICKET_STATUSES.map((s) => s.label).join(" → ")}.</p>
    </>
  );
}
