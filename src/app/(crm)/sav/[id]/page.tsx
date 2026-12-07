import { parseId } from "@/lib/params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, residences, sales, ticketComments, tickets, users } from "@/db/schema";
import { addTicketComment, updateTicket } from "@/app/actions/sav";
import { requireUser } from "@/lib/auth";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDateTime, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getReferentials } from "@/lib/services";
import { Avatar, Card, PageHeader, TicketPriorityBadge, TicketStatusBadge } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const id = parseId((await params).id);
  if (!id) notFound();
  const [row] = await db.select({ t: tickets, c: contacts }).from(tickets).innerJoin(contacts, eq(contacts.id, tickets.contactId)).where(eq(tickets.id, id));
  if (!row) notFound();
  const { t, c } = row;
  const [comments, team, refs, [lot], [sale]] = await Promise.all([
    db.select({ m: ticketComments, by: users.name }).from(ticketComments).leftJoin(users, eq(users.id, ticketComments.userId)).where(eq(ticketComments.ticketId, id)).orderBy(asc(ticketComments.createdAt)),
    db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.active, true), inArray(users.role, ["sav", "adv", "directeur", "admin", "commercial"]))),
    getReferentials(),
    t.lotId ? db.select({ l: lots, r: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.id, t.lotId)) : Promise.resolve([]),
    t.saleId ? db.select().from(sales).where(eq(sales.id, t.saleId)) : Promise.resolve([]),
  ]);
  const canEdit = can(u, "manageTickets") || t.assignedToId === u.id;
  const late = t.dueAt && t.dueAt < new Date() && !["resolu", "clos"].includes(t.status);
  return (
    <>
      <Link href="/sav" className="text-sm text-muted hover:text-ink">← SAV</Link>
      <PageHeader eyebrow={`Ticket ${t.ref}`} title={t.title} sub={`${t.category} · ouvert le ${fmtDateTime(t.createdAt)}`}>
        <TicketPriorityBadge p={t.priority} /><TicketStatusBadge s={t.status} />
      </PageHeader>
      {late && <div className="mb-4 rounded-lg bg-bad/10 px-4 py-2 text-sm text-bad">Hors délai depuis le {fmtDateTime(t.dueAt)}.</div>}
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card title="Description"><p className="whitespace-pre-line text-[13px]">{t.description || "—"}</p></Card>
          <Card title="Échanges">
            <ul className="mb-4 space-y-3">
              {comments.length === 0 && <li className="text-sm text-muted">Aucun échange pour l'instant.</li>}
              {comments.map(({ m, by }) => (
                <li key={m.id} className="flex gap-3"><Avatar name={by} size={30} />
                  <div className="flex-1 rounded-lg border border-line bg-white p-3"><div className="text-xs text-muted"><b className="text-ink">{by ?? "Système"}</b> · {fmtDateTime(m.createdAt)}</div><p className="mt-1 whitespace-pre-line text-[13px]">{m.content}</p></div></li>
              ))}
            </ul>
            <ActionForm action={addTicketComment.bind(null, id)} className="grid gap-2" submit="Ajouter" resetOnOk>
              <textarea name="content" rows={3} className="input" placeholder="Compte rendu d'intervention, réponse au client…" required />
            </ActionForm>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Client & bien">
            <div className="space-y-1.5 text-[13px]">
              <Link href={`/fiche/${c.id}?tab=sav`} className="font-semibold text-brand">{fullName(c)}</Link>
              <div className="text-muted">{c.phone} · {c.email || "—"}</div>
              {lot && <div>Lot : <b>{lot.r}-{lot.l.typology}-{lot.l.numero}</b></div>}
              {sale && <div>Vente : <Link href={`/ventes/${sale.id}`} className="ref">{sale.ref}</Link> {sale.deliveredAt && `· livré le ${fmtDate(sale.deliveredAt)}`}</div>}
              <div>Échéance de traitement : <b className={late ? "text-bad" : ""}>{fmtDateTime(t.dueAt)}</b></div>
              {t.resolvedAt && <div>Résolu le <b>{fmtDateTime(t.resolvedAt)}</b></div>}
            </div>
          </Card>
          {canEdit && (
            <Card title="Traitement">
              <ActionForm action={updateTicket.bind(null, id)} className="grid gap-3">
                <div><label className="label">Statut</label><select name="status" defaultValue={t.status} className="input">{TICKET_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
                <div><label className="label">Priorité</label><select name="priority" defaultValue={t.priority} className="input">{TICKET_PRIORITIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
                <div><label className="label">Catégorie</label><select name="category" defaultValue={t.category} className="input">{refs.sav_categorie.map((x) => <option key={x}>{x}</option>)}</select></div>
                <div><label className="label">Assigné à</label><select name="assignedToId" defaultValue={t.assignedToId ?? ""} className="input"><option value="">—</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
