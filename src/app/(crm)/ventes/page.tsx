import { oneOf, parseId } from "@/lib/params";
import Link from "next/link";
import { aliasedTable, and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { contacts, installments, lots, payments, residences, sales, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { SALE_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDZD, fmtM, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { allocate, saleTotals } from "@/lib/sales";
import { Empty, Kpi, PageHeader, Progress, SaleStatusBadge } from "@/components/ui";

export const metadata = { title: "Ventes & Contrats" };

export default async function VentesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requirePerm("viewSales");
  const p = await searchParams;
  const com = aliasedTable(users, "com");
  const w: (SQL | undefined)[] = [];
  if (u.role === "commercial") w.push(eq(sales.commercialId, u.id));
  const status = oneOf(p.status, SALE_STATUSES.map((x) => x.key));
  if (status) w.push(eq(sales.status, status));
  else w.push(inArray(sales.status, ["en_cours", "signe", "acte", "livre"]));
  const residenceId = parseId(p.residence), commercialId = parseId(p.commercial);
  if (residenceId) w.push(eq(lots.residenceId, residenceId));
  if (commercialId) w.push(eq(sales.commercialId, commercialId));
  if (p.q) w.push(or(ilike(sales.ref, `%${p.q}%`), ilike(contacts.lastName, `%${p.q}%`), ilike(contacts.firstName, `%${p.q}%`), ilike(lots.numero, `%${p.q}%`)));
  const rows = await db.select({ s: sales, c: contacts, lot: lots, res: residences.name, com: com.name }).from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .leftJoin(com, eq(com.id, sales.commercialId)).where(and(...w)).orderBy(desc(sales.createdAt)).limit(1000);
  const ids = rows.map((r) => r.s.id);
  const [inst, pays, resList, coms] = await Promise.all([
    ids.length ? db.select().from(installments).where(inArray(installments.saleId, ids)) : [],
    ids.length ? db.select().from(payments).where(inArray(payments.saleId, ids)) : [],
    db.select().from(residences), db.select({ id: users.id, name: users.name }).from(users).where(eq(users.role, "commercial")),
  ]);
  const data = rows.map((r) => ({ ...r, t: saleTotals(allocate(inst.filter((i) => i.saleId === r.s.id), pays.filter((x) => x.saleId === r.s.id)), r.s.netPrice) }));
  const sum = (f: (x: (typeof data)[number]) => number) => data.reduce((a, x) => a + f(x), 0);
  const ca = sum((x) => x.s.netPrice), paid = sum((x) => x.t.paid), overdue = sum((x) => x.t.overdue);

  return (
    <>
      <PageHeader eyebrow="Commercial" title="Ventes & Contrats" sub="Dossiers de vente : contrat VSP, acte notarié, échéancier, encaissements et livraison">
        <a href={`/api/export?kind=ventes`} className="btn-secondary">Export Excel</a>
        {can(u, "manageSales") && <Link href="/ventes/nouvelle" className="btn-primary">+ Nouvelle vente</Link>}
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Ventes" value={data.length} hint={p.status ? "filtrées" : "hors désistements"} />
        <Kpi label="Chiffre d'affaires (DZD)" value={fmtM(ca)} />
        <Kpi label="Encaissé (DZD)" value={fmtM(paid)} hint={ca ? `${Math.round((paid / ca) * 100)} % du CA` : undefined} />
        <Kpi label="Reste à encaisser (DZD)" value={fmtM(ca - paid)} />
        <Kpi label="Impayés en retard (DZD)" value={fmtM(overdue)} tone={overdue ? "bad" : undefined} />
      </div>
      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input name="q" defaultValue={p.q} placeholder="Réf., client, n° de lot…" className="input lg:col-span-2" />
        <select name="residence" defaultValue={p.residence ?? ""} className="input"><option value="">Toutes les résidences</option>{resList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <select name="status" defaultValue={p.status ?? ""} className="input"><option value="">Statuts actifs</option>{SALE_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        <div className="flex gap-2">{u.role !== "commercial" && <select name="commercial" defaultValue={p.commercial ?? ""} className="input"><option value="">Commercial</option>{coms.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<button className="btn-primary">Filtrer</button></div>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1150px] text-[13px]">
          <thead><tr>{["Référence", "Client", "Lot", "Commercial", "Contrat", "Prix net", "Encaissé", "En retard", "Statut", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{data.map(({ s, c, lot, res, com: cn, t }) => (
            <tr key={s.id} className="hover:bg-cream/60">
              <td className="td"><Link href={`/ventes/${s.id}`} className="ref hover:underline">{s.ref}</Link></td>
              <td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="ref">{c.clientRef}</div></td>
              <td className="td font-mono text-xs">{res}-{lot.typology}-{lot.numero}</td><td className="td">{cn ?? "—"}</td>
              <td className="td">{fmtDate(s.contractDate)}</td><td className="td whitespace-nowrap">{fmtDZD(s.netPrice)}</td>
              <td className="td w-40"><div className="text-xs">{t.paidPct} %</div><Progress value={t.paidPct} /></td>
              <td className={`td whitespace-nowrap ${t.overdue ? "font-semibold text-bad" : "text-muted"}`}>{t.overdue ? fmtDZD(t.overdue) : "—"}</td>
              <td className="td"><SaleStatusBadge s={s.status} /></td>
              <td className="td"><Link href={`/ventes/${s.id}`} className="btn-secondary btn-sm">Dossier</Link></td>
            </tr>
          ))}</tbody>
        </table>
        {data.length === 0 && <Empty>Aucune vente.</Empty>}
      </div>
    </>
  );
}
