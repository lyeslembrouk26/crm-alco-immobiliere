import Link from "next/link";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, payments, reservations, residences, sales, tickets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Card, Empty, LotStatusBadge, PageHeader, SaleStatusBadge, StageBadge, TicketStatusBadge } from "@/components/ui";

export const metadata = { title: "Recherche" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireUser();
  const term = ((await searchParams).q ?? "").trim();
  if (!term) return <><PageHeader title="Recherche" sub="Tapez un nom, un téléphone, un email, une référence (LEAD-, CLI-, RSV-, VTE-, ENC-, SAV-) ou un numéro de lot." /><div className="card"><Empty>Utilisez la barre de recherche en haut de page (raccourci Ctrl K).</Empty></div></>;
  const like = `%${term}%`;
  const digits = term.replace(/\D/g, "");
  const mine = !can(u, "seeAllContacts") ? or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId)) : undefined;
  const [cs, ls, rs, ss, ps, ts] = await Promise.all([
    db.select().from(contacts).where(and(mine, or(ilike(contacts.lastName, like), ilike(contacts.firstName, like), ilike(contacts.email, like), ilike(contacts.ref, like), ilike(contacts.clientRef, like),
      digits.length >= 4 ? ilike(contacts.phoneNorm, `%${digits}%`) : undefined))).limit(30),
    db.select({ l: lots, r: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(or(ilike(lots.numero, like), ilike(residences.name, like))).limit(20),
    db.select({ r: reservations, c: contacts }).from(reservations).innerJoin(contacts, eq(contacts.id, reservations.contactId)).where(and(mine, ilike(reservations.ref, like))).limit(10),
    can(u, "viewSales") ? db.select({ s: sales, c: contacts }).from(sales).innerJoin(contacts, eq(contacts.id, sales.contactId)).where(and(u.role === "commercial" ? eq(sales.commercialId, u.id) : undefined, ilike(sales.ref, like))).limit(10) : Promise.resolve([]),
    can(u, "viewFinance") ? db.select({ p: payments, s: sales }).from(payments).innerJoin(sales, eq(sales.id, payments.saleId)).where(or(ilike(payments.ref, like), ilike(payments.reference, like))).limit(10) : Promise.resolve([]),
    u.role !== "hotesse" ? db.select({ t: tickets, c: contacts }).from(tickets).innerJoin(contacts, eq(contacts.id, tickets.contactId)).where(or(ilike(tickets.ref, like), ilike(tickets.title, like))).limit(10) : Promise.resolve([]),
  ]);
  const total = cs.length + ls.length + rs.length + ss.length + ps.length + ts.length;
  return (
    <>
      <PageHeader title={`Recherche : « ${term} »`} sub={`${total} résultat(s)`} />
      {total === 0 && <div className="card"><Empty>Aucun résultat.</Empty></div>}
      <div className="grid gap-4 xl:grid-cols-2">
        {cs.length > 0 && <Card title={`Prospects & clients (${cs.length})`} pad={false}><table className="w-full text-[13px]"><tbody>{cs.map((c) => (
          <tr key={c.id}><td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="ref">{c.clientRef ?? c.ref}</div></td><td className="td">{c.phone}<div className="text-xs text-muted">{c.email}</div></td><td className="td"><StageBadge stage={c.stage} />{c.archivedAt && <span className="ml-1 text-[10px] text-muted">archivé</span>}</td></tr>
        ))}</tbody></table></Card>}
        {ls.length > 0 && <Card title={`Lots (${ls.length})`} pad={false}><table className="w-full text-[13px]"><tbody>{ls.map(({ l, r }) => (
          <tr key={l.id}><td className="td"><Link href={`/stock/lot/${l.id}`} className="font-mono text-xs font-semibold text-brand">{r}-{l.typology}-{l.numero}</Link></td><td className="td">{fmtDZD(l.price)}</td><td className="td"><LotStatusBadge s={l.status} /></td></tr>
        ))}</tbody></table></Card>}
        {rs.length > 0 && <Card title="Réservations" pad={false}><table className="w-full text-[13px]"><tbody>{rs.map(({ r, c }) => (
          <tr key={r.id}><td className="td ref">{r.ref}</td><td className="td"><Link href={`/fiche/${c.id}?tab=ventes`} className="hover:text-brand">{fullName(c)}</Link></td><td className="td">{r.status}</td><td className="td">{fmtDate(r.createdAt)}</td></tr>
        ))}</tbody></table></Card>}
        {ss.length > 0 && <Card title="Ventes" pad={false}><table className="w-full text-[13px]"><tbody>{ss.map(({ s, c }) => (
          <tr key={s.id}><td className="td"><Link href={`/ventes/${s.id}`} className="ref">{s.ref}</Link></td><td className="td">{fullName(c)}</td><td className="td">{fmtDZD(s.netPrice)}</td><td className="td"><SaleStatusBadge s={s.status} /></td></tr>
        ))}</tbody></table></Card>}
        {ps.length > 0 && <Card title="Encaissements" pad={false}><table className="w-full text-[13px]"><tbody>{ps.map(({ p, s }) => (
          <tr key={p.id}><td className="td ref">{p.ref}</td><td className="td"><Link href={`/ventes/${s.id}`} className="ref">{s.ref}</Link></td><td className="td">{fmtDZD(p.amount)}</td><td className="td">{fmtDate(p.paidAt)}</td></tr>
        ))}</tbody></table></Card>}
        {ts.length > 0 && <Card title="Tickets SAV" pad={false}><table className="w-full text-[13px]"><tbody>{ts.map(({ t, c }) => (
          <tr key={t.id}><td className="td"><Link href={`/sav/${t.id}`} className="ref">{t.ref}</Link></td><td className="td">{t.title}</td><td className="td">{fullName(c)}</td><td className="td"><TicketStatusBadge s={t.status} /></td></tr>
        ))}</tbody></table></Card>}
      </div>
    </>
  );
}
