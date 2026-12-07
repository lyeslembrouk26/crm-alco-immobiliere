import { parseDay } from "@/lib/params";
import Link from "next/link";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { contacts, installments, lots, payments, residences, sales, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/constants";
import { monthStr, todayStr } from "@/lib/dates";
import { fmtDate, fmtDZD, fmtM, fullName } from "@/lib/format";
import { allocate, INSTALLMENT_STATES } from "@/lib/sales";
import { Empty, HBars, InstallmentBadge, Kpi, PageHeader } from "@/components/ui";

export const metadata = { title: "Encaissements" };

export default async function EncaissementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePerm("viewFinance");
  const p = await searchParams;
  const tab = p.tab ?? "echeances";
  const state = p.state ?? "en_retard";
  const from = parseDay(p.from) ?? `${monthStr()}-01`, to = parseDay(p.to) ?? todayStr();

  const sls = await db.select({ s: sales, c: contacts, lot: lots, res: residences }).from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .where(inArray(sales.status, ["en_cours", "signe", "acte", "livre"]));
  const ids = sls.map((x) => x.s.id);
  const [inst, pays, journal] = await Promise.all([
    ids.length ? db.select().from(installments).where(inArray(installments.saleId, ids)) : [],
    ids.length ? db.select().from(payments).where(inArray(payments.saleId, ids)) : [],
    db.select({ p: payments, s: sales, c: contacts, by: users.name }).from(payments).innerJoin(sales, eq(sales.id, payments.saleId))
      .innerJoin(contacts, eq(contacts.id, sales.contactId)).leftJoin(users, eq(users.id, payments.createdById))
      .where(and(gte(payments.paidAt, from), lte(payments.paidAt, to))).orderBy(desc(payments.paidAt), desc(payments.id)),
  ]);
  const rows = sls.flatMap((x) => allocate(inst.filter((i) => i.saleId === x.s.id), pays.filter((y) => y.saleId === x.s.id)).map((i) => ({ ...x, i })));
  const sum = (f: (r: (typeof rows)[number]) => boolean, k: "remaining" | "amount" | "paid" = "remaining") => rows.filter(f).reduce((a, r) => a + r.i[k], 0);
  const valid = journal.filter((j) => !j.p.cancelledAt);
  const month = monthStr();
  const paidMonth = pays.filter((x) => !x.cancelledAt && x.paidAt.startsWith(month)).reduce((a, x) => a + x.amount, 0);
  const paidYear = pays.filter((x) => !x.cancelledAt && x.paidAt.startsWith(month.slice(0, 4))).reduce((a, x) => a + x.amount, 0);
  const shown = rows.filter((r) => state === "all" || r.i.state === state).sort((a, b) => (a.i.dueDate ?? "9999").localeCompare(b.i.dueDate ?? "9999"));
  const byRes = [...new Set(rows.map((r) => r.res.name))].map((name) => ({
    label: name, value: rows.filter((r) => r.res.name === name).reduce((a, r) => a + r.i.paid, 0),
    sub: `/ ${fmtM(rows.filter((r) => r.res.name === name).reduce((a, r) => a + r.i.amount, 0))}`,
  }));

  return (
    <>
      <PageHeader eyebrow="Commercial" title="Encaissements" sub="Échéanciers VSP, appels de fonds, retards de paiement et journal des encaissements">
        <a href={`/api/export?kind=encaissements&from=${from}&to=${to}`} className="btn-secondary">Export Excel</a>
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Kpi label="Encaissé ce mois" value={fmtM(paidMonth)} />
        <Kpi label="Encaissé cette année" value={fmtM(paidYear)} />
        <Kpi label="En retard" value={fmtM(sum((r) => r.i.state === "en_retard"))} tone="bad" hint={`${rows.filter((r) => r.i.state === "en_retard").length} tranche(s)`} />
        <Kpi label="Exigible (appelé)" value={fmtM(sum((r) => r.i.state === "exigible" || r.i.state === "partielle"))} tone="warn" />
        <Kpi label="À venir (non appelé)" value={fmtM(sum((r) => r.i.state === "a_venir"))} />
        <Kpi label="Reste global à encaisser" value={fmtM(sum(() => true))} />
      </div>
      <div className="mb-4 flex gap-1 border-b border-line">
        {[["echeances", "Échéances"], ["journal", "Journal des encaissements"], ["residences", "Par résidence"]].map(([k, l]) => (
          <Link key={k} href={`?tab=${k}`} className={`tab ${tab === k ? "tab-active" : ""}`}>{l}</Link>
        ))}
      </div>

      {tab === "echeances" && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {(["en_retard", "exigible", "partielle", "a_venir", "payee", "all"] as const).map((k) => (
              <Link key={k} href={`?tab=echeances&state=${k}`} className={`rounded-full border px-3 py-1 text-xs font-semibold ${state === k ? "border-brand bg-brand text-white" : "border-line bg-white text-muted"}`}>
                {k === "all" ? "Toutes" : INSTALLMENT_STATES[k].label} ({k === "all" ? rows.length : rows.filter((r) => r.i.state === k).length})
              </Link>
            ))}
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[1100px] text-[13px]">
              <thead><tr>{["Client", "Vente", "Résidence / lot", "Tranche", "Montant", "Échéance", "Payé", "Reste", "Statut", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{shown.slice(0, 500).map(({ s, c, lot, res, i }) => (
                <tr key={i.id} className="hover:bg-cream/60">
                  <td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="text-[11px] text-muted">{c.phone}</div></td>
                  <td className="td"><Link href={`/ventes/${s.id}`} className="ref">{s.ref}</Link></td>
                  <td className="td font-mono text-xs">{res.name}-{lot.typology}-{lot.numero}</td><td className="td">{i.label}</td>
                  <td className="td whitespace-nowrap">{fmtDZD(i.amount)}</td><td className="td">{fmtDate(i.dueDate)}</td>
                  <td className="td whitespace-nowrap">{i.paid ? fmtDZD(i.paid) : "—"}</td><td className="td whitespace-nowrap font-semibold">{i.remaining ? fmtDZD(i.remaining) : "—"}</td>
                  <td className="td"><InstallmentBadge s={i.state} /></td>
                  <td className="td"><span className="flex gap-1.5">{i.remaining > 0 && (i.calledAt || i.dueDate) && <a href={`/print/appel-fonds/${i.id}`} target="_blank" className="btn-secondary btn-sm">Lettre</a>}<Link href={`/ventes/${s.id}`} className="btn-secondary btn-sm">Encaisser</Link></span></td>
                </tr>
              ))}</tbody>
            </table>
            {shown.length === 0 && <Empty>Aucune échéance dans cette catégorie.</Empty>}
          </div>
        </>
      )}

      {tab === "journal" && (
        <>
          <form className="card mb-4 flex flex-wrap items-end gap-3 p-4">
            <input type="hidden" name="tab" value="journal" />
            <div><label className="label">Du</label><input type="date" name="from" defaultValue={from} className="input" /></div>
            <div><label className="label">Au</label><input type="date" name="to" defaultValue={to} className="input" /></div>
            <button className="btn-primary">Afficher</button>
            <div className="ml-auto flex flex-wrap gap-4 text-[13px]">
              <span>Total : <b>{fmtDZD(valid.reduce((a, j) => a + j.p.amount, 0))}</b></span>
              {PAYMENT_METHODS.map((m) => { const v = valid.filter((j) => j.p.method === m.key).reduce((a, j) => a + j.p.amount, 0); return v ? <span key={m.key} className="text-muted">{m.label} : {fmtDZD(v)}</span> : null; })}
            </div>
          </form>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead><tr>{["Réf.", "Date", "Client", "Vente", "Montant", "Mode", "Référence", "Saisi par", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{journal.map(({ p: x, s, c, by }) => (
                <tr key={x.id} className={x.cancelledAt ? "opacity-50 line-through" : ""}>
                  <td className="td ref">{x.ref}</td><td className="td">{fmtDate(x.paidAt)}</td><td className="td">{fullName(c)}</td>
                  <td className="td"><Link href={`/ventes/${s.id}`} className="ref">{s.ref}</Link></td><td className="td whitespace-nowrap font-semibold">{fmtDZD(x.amount)}</td>
                  <td className="td">{paymentMethodLabel(x.method)}</td><td className="td">{[x.reference, x.bank].filter(Boolean).join(" · ") || "—"}</td><td className="td">{by ?? "—"}</td>
                  <td className="td"><a href={`/print/recu/${x.id}`} target="_blank" className="text-xs font-semibold text-brand">Reçu</a></td>
                </tr>
              ))}</tbody>
            </table>
            {journal.length === 0 && <Empty>Aucun encaissement sur la période.</Empty>}
          </div>
        </>
      )}

      {tab === "residences" && (
        <div className="card p-5"><h3 className="mb-4 text-lg font-semibold">Encaissé / montant appelable par résidence</h3><HBars rows={byRes} format={(n) => fmtM(n)} /></div>
      )}
    </>
  );
}
