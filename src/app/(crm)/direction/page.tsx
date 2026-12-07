import Link from "next/link";
import { sql } from "drizzle-orm";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { installments, payments, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { STAGE_ORDER, STAGES } from "@/lib/constants";
import { monthStr, todayStr } from "@/lib/dates";
import { fmtDZD, fmtHours, fmtM, pct } from "@/lib/format";
import { allocate } from "@/lib/sales";
import { Card, HBars, Kpi, PageHeader, Progress, VBars } from "@/components/ui";

export const metadata = { title: "Direction & rapports" };
type R = Record<string, unknown>;
const q = async <T extends R>(s: ReturnType<typeof sql>) => (await db.execute(s)).rows as T[];

export default async function DirectionPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requirePerm("viewDirection");
  const { period = "year" } = await searchParams;
  const today = todayStr();
  const from = period === "month" ? `${monthStr()}-01` : period === "12m" ? `${monthStr(-11)}-01` : `${today.slice(0, 4)}-01-01`;
  const ACTIVE = sql`('en_cours','signe','acte','livre')`;

  const [[k], months, cashMonths, byRes, perf, bySource, lost, funnel, [m2]] = await Promise.all([
    q<{ n: number; ca: number; cash: number; leads: number; stock: number; lots: number; sold: number }>(sql`
      SELECT (SELECT count(*) FROM sales WHERE status IN ${ACTIVE} AND created_at >= ${from})::int n,
             (SELECT coalesce(sum(net_price),0) FROM sales WHERE status IN ${ACTIVE} AND created_at >= ${from})::bigint ca,
             (SELECT coalesce(sum(amount),0) FROM payments WHERE cancelled_at IS NULL AND paid_at >= ${from})::bigint cash,
             (SELECT count(*) FROM contacts WHERE created_at >= ${from})::int leads,
             (SELECT coalesce(sum(price),0) FROM lots WHERE status = 'libre')::bigint stock,
             (SELECT count(*) FROM lots)::int lots, (SELECT count(*) FROM lots WHERE status = 'vendu')::int sold`),
    q<{ m: string; n: number; ca: number }>(sql`
      SELECT to_char(g, 'YYYY-MM') m, count(s.id)::int n, coalesce(sum(s.net_price),0)::bigint ca
      FROM generate_series(date_trunc('month', now()) - interval '11 month', date_trunc('month', now()), interval '1 month') g
      LEFT JOIN sales s ON date_trunc('month', s.created_at) = g AND s.status IN ${ACTIVE} GROUP BY g ORDER BY g`),
    q<{ m: string; v: number }>(sql`
      SELECT to_char(g, 'YYYY-MM') m, coalesce(sum(p.amount),0)::bigint v
      FROM generate_series(date_trunc('month', now()) - interval '11 month', date_trunc('month', now()), interval '1 month') g
      LEFT JOIN payments p ON date_trunc('month', p.paid_at::timestamp) = g AND p.cancelled_at IS NULL GROUP BY g ORDER BY g`),
    q<{ id: number; name: string; total: number; libre: number; opt: number; vendu: number; ca: number; progress: number }>(sql`
      SELECT r.id, r.name, r.progress, count(l.id)::int total, count(l.id) FILTER (WHERE l.status='libre')::int libre,
        count(l.id) FILTER (WHERE l.status IN ('option','reserve'))::int opt, count(l.id) FILTER (WHERE l.status='vendu')::int vendu,
        (SELECT coalesce(sum(s.net_price),0) FROM sales s JOIN lots l2 ON l2.id = s.lot_id WHERE l2.residence_id = r.id AND s.status IN ${ACTIVE})::bigint ca
      FROM residences r LEFT JOIN lots l ON l.residence_id = r.id GROUP BY r.id ORDER BY r.name`),
    q<{ id: number; name: string; leads: number; rdv: number; ventes: number; ca: number; caMonth: number; delay: number | null; target: number | null; targetSales: number | null }>(sql`
      SELECT u.id, u.name,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.created_at >= ${from})::int leads,
        (SELECT count(*) FROM appointments a WHERE a.user_id = u.id AND a.scheduled_at >= ${from} AND a.status <> 'annule')::int rdv,
        (SELECT count(*) FROM sales s WHERE s.commercial_id = u.id AND s.created_at >= ${from} AND s.status IN ${ACTIVE})::int ventes,
        (SELECT coalesce(sum(net_price),0) FROM sales s WHERE s.commercial_id = u.id AND s.created_at >= ${from} AND s.status IN ${ACTIVE})::bigint ca,
        (SELECT coalesce(sum(net_price),0) FROM sales s WHERE s.commercial_id = u.id AND s.created_at >= ${monthStr() + "-01"} AND s.status IN ${ACTIVE})::bigint "caMonth",
        (SELECT avg(extract(epoch FROM (c.first_contact_at - c.created_at))/3600) FROM contacts c WHERE c.commercial_id = u.id AND c.first_contact_at IS NOT NULL AND c.created_at >= ${from})::float delay,
        (SELECT revenue FROM targets t WHERE t.user_id = u.id AND t.month = ${monthStr()})::bigint target,
        (SELECT sales FROM targets t WHERE t.user_id = u.id AND t.month = ${monthStr()})::int "targetSales"
      FROM users u WHERE u.role = 'commercial' AND u.active ORDER BY ca DESC, ventes DESC`),
    q<{ source: string; leads: number; ventes: number }>(sql`
      SELECT coalesce(nullif(c.source,''),'Non renseignée') source, count(*)::int leads,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM sales s WHERE s.contact_id = c.id AND s.status IN ${ACTIVE}))::int ventes
      FROM contacts c WHERE c.created_at >= ${from} GROUP BY 1 ORDER BY 2 DESC`),
    q<{ reason: string; n: number }>(sql`SELECT coalesce(nullif(lost_reason,''),'Non renseigné') reason, count(*)::int n FROM contacts WHERE stage = 'perdu' GROUP BY 1 ORDER BY 2 DESC`),
    q<{ stage: string; n: number }>(sql`SELECT stage, count(*)::int n FROM contacts WHERE archived_at IS NULL AND created_at >= ${from} GROUP BY stage`),
    q<{ m2: number | null }>(sql`SELECT avg(s.net_price / nullif(l.surface,0))::float m2 FROM sales s JOIN lots l ON l.id = s.lot_id WHERE s.status IN ${ACTIVE} AND l.property_type = 'Appartement'`),
  ]);

  // Recouvrement : imputation des paiements sur toutes les ventes actives
  const act = await db.select().from(sales).where(inArray(sales.status, ["en_cours", "signe", "acte", "livre"]));
  const ids = act.map((s) => s.id);
  const [inst, pays] = ids.length ? await Promise.all([db.select().from(installments).where(inArray(installments.saleId, ids)), db.select().from(payments).where(inArray(payments.saleId, ids))]) : [[], []];
  const states = act.flatMap((s) => allocate(inst.filter((i) => i.saleId === s.id), pays.filter((p) => p.saleId === s.id), today));
  const overdue = states.filter((s) => s.state === "en_retard").reduce((a, s) => a + s.remaining, 0);
  const remaining = act.reduce((a, s) => a + s.netPrice, 0) - states.reduce((a, s) => a + s.paid, 0);

  const reach = STAGE_ORDER.map((st, i) => ({ label: STAGES.find((s) => s.key === st)!.label, value: funnel.filter((f) => STAGE_ORDER.indexOf(f.stage) >= i).reduce((a, f) => a + Number(f.n), 0) }));
  const leadsTotal = funnel.reduce((a, f) => a + Number(f.n), 0);
  const monthLabel = (m: string) => new Date(m + "-15").toLocaleDateString("fr-FR", { month: "short" });

  return (
    <>
      <PageHeader eyebrow="Pilotage" title="Direction & rapports" sub="Ventes, encaissements, écoulement du stock, performance commerciale et marketing">
        <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
          {[["month", "Mois en cours"], ["year", "Année en cours"], ["12m", "12 derniers mois"]].map(([k, l]) => (
            <Link key={k} href={`?period=${k}`} className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${period === k ? "bg-brand text-white" : "text-muted"}`}>{l}</Link>
          ))}
        </div>
        <a href={`/api/export?kind=direction&from=${from}`} className="btn-secondary">Export Excel</a>
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="CA signé sur la période" value={fmtM(Number(k.ca))} hint={`${k.n} vente(s) · ${k.leads} leads`} />
        <Kpi label="Encaissé sur la période" value={fmtM(Number(k.cash))} />
        <Kpi label="Reste à encaisser (global)" value={fmtM(remaining)} />
        <Kpi label="Impayés en retard" value={fmtM(overdue)} tone={overdue ? "bad" : undefined} />
        <Kpi label="Taux d'écoulement" value={`${pct(k.sold, k.lots)} %`} hint={`${k.sold} lots vendus / ${k.lots}`} />
        <Kpi label="Stock libre valorisé" value={fmtM(Number(k.stock))} />
        <Kpi label="Prix moyen m² vendu" value={m2?.m2 ? fmtDZD(Math.round(m2.m2)) : "—"} />
        <Kpi label="Conversion lead → vente" value={`${pct(reach[5]?.value ?? 0, leadsTotal)} %`} hint="cohorte de la période" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Ventes signées par mois (CA)"><VBars data={months.map((m) => ({ label: monthLabel(m.m), value: Number(m.ca) }))} format={(n) => fmtM(n)} /></Card>
        <Card title="Encaissements par mois"><VBars data={cashMonths.map((m) => ({ label: monthLabel(m.m), value: Number(m.v) }))} format={(n) => fmtM(n)} /></Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Entonnoir de conversion">
          <div className="space-y-2">
            {reach.map((r, i) => (
              <div key={r.label}>
                <div className="flex justify-between text-[13px]"><span>{r.label}</span><b>{r.value} <span className="font-normal text-muted">({pct(r.value, leadsTotal)} %)</span></b></div>
                <div className="mt-1 h-5 rounded bg-line/50"><div className="h-5 rounded" style={{ width: `${pct(r.value, leadsTotal)}%`, background: STAGES[i].color, minWidth: r.value ? 6 : 0 }} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Sources : leads → ventes">
          <HBars rows={bySource.slice(0, 10).map((s) => ({ label: s.source, value: s.leads, sub: `· ${s.ventes} vente(s) · ${pct(s.ventes, s.leads)} %` }))} />
        </Card>
        <Card title="Motifs de perte"><HBars rows={lost.map((l) => ({ label: l.reason, value: l.n }))} color="#B2453A" /></Card>
      </div>

      <Card title="Programmes : écoulement et chiffre d'affaires" className="mt-4" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
          <thead><tr>{["Résidence", "Lots", "Libres", "Options / réservés", "Vendus", "Écoulement", "Travaux", "CA signé"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{byRes.map((r) => (
            <tr key={r.id}><td className="td"><Link href={`/programmes/${r.id}`} className="font-semibold hover:text-brand">{r.name}</Link></td><td className="td">{r.total}</td><td className="td">{r.libre}</td><td className="td">{r.opt}</td><td className="td">{r.vendu}</td>
              <td className="td w-48"><div className="text-xs">{pct(r.vendu, r.total)} %</div><Progress value={pct(r.vendu, r.total)} /></td>
              <td className="td w-40"><div className="text-xs">{r.progress} %</div><Progress value={r.progress} /></td><td className="td whitespace-nowrap font-semibold">{fmtM(Number(r.ca))}</td></tr>
          ))}</tbody></table></div>
      </Card>

      <Card title="Performance commerciale" className="mt-4" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-[13px]">
          <thead><tr>{["Commercial", "Leads", "RDV", "Ventes", "CA", "Conversion", "Délai 1er contact", "Objectif CA du mois"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{perf.map((p) => (
            <tr key={p.id}><td className="td font-semibold">{p.name}</td><td className="td">{p.leads}</td><td className="td">{p.rdv}</td><td className="td">{p.ventes}</td>
              <td className="td whitespace-nowrap">{fmtM(Number(p.ca))}</td><td className="td">{pct(p.ventes, p.leads)} %</td><td className="td">{fmtHours(p.delay)}</td>
              <td className="td w-48">{p.target ? <><div className="text-xs">{fmtM(Number(p.target))}</div><Progress value={pct(Number(p.caMonth), Number(p.target))} /><div className="text-[10px] text-muted">{fmtM(Number(p.caMonth))} réalisés</div></> : <span className="text-muted">—</span>}</td></tr>
          ))}</tbody></table></div>
      </Card>
    </>
  );
}
