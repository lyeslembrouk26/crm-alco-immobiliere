import { parseId } from "@/lib/params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, priceHistory, reservations, residences, sales, users, waitlist } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { Card, Empty, LotStatusBadge, PageHeader, SaleStatusBadge } from "@/components/ui";
import { ReservationForm } from "@/components/reservation-form";

export default async function LotPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const id = parseId((await params).id);
  if (!id) notFound();
  const [row] = await db.select({ l: lots, r: residences }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.id, id));
  if (!row) notFound();
  const { l, r } = row;
  const [resvs, sls, hist, waits, eligible, { rules }] = await Promise.all([
    db.select({ x: reservations, c: contacts }).from(reservations).innerJoin(contacts, eq(contacts.id, reservations.contactId)).where(eq(reservations.lotId, id)).orderBy(desc(reservations.createdAt)),
    db.select({ x: sales, c: contacts }).from(sales).innerJoin(contacts, eq(contacts.id, sales.contactId)).where(eq(sales.lotId, id)).orderBy(desc(sales.createdAt)),
    db.select({ h: priceHistory, by: users.name }).from(priceHistory).leftJoin(users, eq(users.id, priceHistory.userId)).where(eq(priceHistory.lotId, id)).orderBy(desc(priceHistory.createdAt)),
    db.select({ w: waitlist, c: contacts }).from(waitlist).innerJoin(contacts, eq(contacts.id, waitlist.contactId))
      .where(and(inArray(waitlist.status, ["active", "notifie"]), or(isNull(waitlist.residenceId), eq(waitlist.residenceId, l.residenceId)),
        or(eq(waitlist.typology, ""), eq(waitlist.typology, l.typology)), or(isNull(waitlist.budgetMax), gte(waitlist.budgetMax, l.price)))),
    l.status === "libre" && can(u, "reserve") ? db.select().from(contacts).where(and(isNull(contacts.archivedAt), u.role === "commercial" ? or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId)) : undefined)).orderBy(contacts.lastName).limit(3000) : Promise.resolve([]),
    getSettings(),
  ]);
  const label = `${r.name}-${l.typology}-${l.numero}`;
  return (
    <>
      <Link href={`/stock?residence=${r.id}`} className="text-sm text-muted hover:text-ink">← Disponibilités</Link>
      <PageHeader eyebrow={r.name} title={`Lot ${l.numero}`} sub={`${l.propertyType} ${l.typology} · ${l.building ? `bloc ${l.building} · ` : ""}étage ${l.floor ?? "—"}`}><LotStatusBadge s={l.status} /></PageHeader>
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Card title="Caractéristiques">
          <dl className="space-y-2 text-[13px]">
            {[["Référence", label], ["Surface", l.surface ? `${Number(l.surface)} m²` : "—"], ["Chambres", l.bedrooms ?? "—"], ["Balcon / terrasse", l.hasBalcony ? "Oui" : "Non"], ["Orientation", l.orientation || "—"],
              ["Prix catalogue", fmtDZD(l.price)], ["Prix au m²", l.surface ? fmtDZD(Math.round(l.price / Number(l.surface))) : "—"], ["Livraison prévue", fmtDate(r.deliveryDate)], ["Notes", l.notes || "—"]].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-3 border-b border-line/50 pb-1.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </Card>
        <div className="space-y-4">
          {l.status === "libre" && can(u, "reserve") && (
            <Card title="Poser une option ou une réservation sur ce lot">
              <ReservationForm fixedLotId={l.id} residences={[{ id: r.id, name: r.name }]} lots={[{ id: l.id, residenceId: r.id, label, price: l.price }]} optionDays={rules.optionDays}
                approvalPct={can(u, "approveDiscount") ? undefined : rules.discountApprovalPct} contacts={eligible.map((c) => ({ id: c.id, label: `${fullName(c)} — ${(c.isClient && c.clientRef) || c.ref}` }))} />
            </Card>
          )}
          <Card title={`Liste d'attente correspondante (${waits.length})`} pad={false}>
            {waits.length === 0 ? <Empty>Personne n'attend ce type de bien.</Empty> : (
              <table className="w-full text-[13px]"><tbody>{waits.map(({ w, c }) => (
                <tr key={w.id}><td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link></td><td className="td">{c.phone}</td><td className="td">{w.budgetMax ? `≤ ${fmtDZD(w.budgetMax)}` : "—"}</td><td className="td text-muted">inscrit le {fmtDate(w.createdAt)}</td></tr>
              ))}</tbody></table>
            )}
          </Card>
          <Card title="Historique commercial" pad={false}>
            {resvs.length + sls.length === 0 ? <Empty>Aucun engagement sur ce lot.</Empty> : (
              <table className="w-full text-[13px]"><tbody>
                {sls.map(({ x, c }) => <tr key={`s${x.id}`}><td className="td"><Link href={`/ventes/${x.id}`} className="ref">{x.ref}</Link></td><td className="td">Vente</td><td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold">{fullName(c)}</Link></td><td className="td">{fmtDZD(x.netPrice)}</td><td className="td"><SaleStatusBadge s={x.status} /></td><td className="td">{fmtDate(x.createdAt)}</td></tr>)}
                {resvs.map(({ x, c }) => <tr key={`r${x.id}`}><td className="td ref">{x.ref}</td><td className="td">{x.type === "option" ? "Option" : "Réservation"}</td><td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold">{fullName(c)}</Link></td><td className="td">{fmtDZD(x.netPrice)}</td><td className="td">{x.status}</td><td className="td">{fmtDate(x.createdAt)}</td></tr>)}
              </tbody></table>
            )}
          </Card>
          {hist.length > 0 && (
            <Card title="Historique des prix" pad={false}>
              <table className="w-full text-[13px]"><tbody>{hist.map(({ h, by }) => (
                <tr key={h.id}><td className="td">{fmtDateTime(h.createdAt)}</td><td className="td">{fmtDZD(h.oldPrice)} → <b>{fmtDZD(h.newPrice)}</b></td><td className="td">{h.reason}</td><td className="td">{by ?? "—"}</td></tr>
              ))}</tbody></table>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
