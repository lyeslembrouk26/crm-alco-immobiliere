import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { saveTargets } from "@/app/actions/marketing";
import { requireUser } from "@/lib/auth";
import { monthStr } from "@/lib/dates";
import { fmtDZD, fmtM, pct } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Card, Empty, Kpi, PageHeader, Progress } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";

export const metadata = { title: "Objectifs & commissions" };
type Row = { id: number; name: string; leads: number; rdv: number; ventes: number; ca: number; commission: number; t_leads: number | null; t_rdv: number | null; t_sales: number | null; t_revenue: number | null };

export default async function ObjectifsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const u = await requireUser();
  if (["hotesse", "sav"].includes(u.role)) return <div className="card p-10 text-center">Accès réservé.</div>;
  const { month: m } = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(m ?? "") ? m! : monthStr();
  const start = `${month}-01`;
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const prev = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7);
  const ACTIVE = sql`('en_cours','signe','acte','livre')`;
  const rows = (await db.execute(sql`
    SELECT u.id, u.name,
      (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.created_at >= ${start} AND c.created_at < ${end})::int leads,
      (SELECT count(*) FROM appointments a WHERE a.user_id = u.id AND a.status <> 'annule' AND a.scheduled_at >= ${start} AND a.scheduled_at < ${end})::int rdv,
      (SELECT count(*) FROM sales s WHERE s.commercial_id = u.id AND s.status IN ${ACTIVE} AND s.created_at >= ${start} AND s.created_at < ${end})::int ventes,
      (SELECT coalesce(sum(net_price),0) FROM sales s WHERE s.commercial_id = u.id AND s.status IN ${ACTIVE} AND s.created_at >= ${start} AND s.created_at < ${end})::bigint ca,
      (SELECT coalesce(sum(net_price * commission_pct / 100),0) FROM sales s WHERE s.commercial_id = u.id AND s.status IN ${ACTIVE} AND s.created_at >= ${start} AND s.created_at < ${end})::bigint commission,
      t.leads t_leads, t.rdv t_rdv, t.sales t_sales, t.revenue t_revenue
    FROM users u LEFT JOIN targets t ON t.user_id = u.id AND t.month = ${month}
    WHERE u.role = 'commercial' AND u.active ${u.role === "commercial" ? sql`AND u.id = ${u.id}` : sql``} ORDER BY u.name`)).rows as Row[];
  const partnersDue = (await db.execute(sql`
    SELECT p.name, count(s.id)::int n, coalesce(sum(s.net_price * s.partner_commission_pct / 100),0)::bigint due
    FROM sales s JOIN partners p ON p.id = s.partner_id WHERE s.status IN ${ACTIVE} AND s.created_at >= ${start} AND s.created_at < ${end} GROUP BY p.name ORDER BY due DESC`)).rows as { name: string; n: number; due: number }[];
  const tot = (k: keyof Row) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const label = new Date(start + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const Bar = ({ v, t, money }: { v: number; t: number | null; money?: boolean }) => (
    <div><div className="flex justify-between text-xs"><b>{money ? fmtM(v) : v}</b><span className="text-muted">{t ? `/ ${money ? fmtM(Number(t)) : t}` : "pas d'objectif"}</span></div>
      <Progress value={t ? pct(v, Number(t)) : 0} className="mt-1" /></div>
  );

  return (
    <>
      <PageHeader eyebrow="Administration" title="Objectifs & commissions" sub={`Réalisé vs objectifs — ${label}`}>
        <Link href={`?month=${prev}`} className="btn-secondary">← Mois précédent</Link>
        <Link href={`?month=${next}`} className="btn-secondary">Mois suivant →</Link>
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Leads" value={tot("leads")} hint={tot("t_leads") ? `objectif ${tot("t_leads")}` : undefined} />
        <Kpi label="Ventes" value={tot("ventes")} hint={tot("t_sales") ? `objectif ${tot("t_sales")}` : undefined} />
        <Kpi label="CA signé" value={fmtM(tot("ca"))} hint={tot("t_revenue") ? `${pct(tot("ca"), tot("t_revenue"))} % de l'objectif` : undefined} />
        <Kpi label="Commissions commerciales" value={fmtDZD(tot("commission"))} />
      </div>
      <div className="space-y-3">
        {rows.length === 0 && <div className="card"><Empty>Aucun commercial actif.</Empty></div>}
        {rows.map((r) => (
          <div key={r.id} className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold">{r.name}</h3><span className="text-[13px]">Commission du mois : <b>{fmtDZD(Number(r.commission))}</b></span></div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div><div className="label">Leads</div><Bar v={r.leads} t={r.t_leads} /></div>
              <div><div className="label">RDV</div><Bar v={r.rdv} t={r.t_rdv} /></div>
              <div><div className="label">Ventes</div><Bar v={r.ventes} t={r.t_sales} /></div>
              <div><div className="label">Chiffre d'affaires</div><Bar v={Number(r.ca)} t={r.t_revenue} money /></div>
            </div>
            {can(u, "manageTargets") && (
              <details className="mt-3"><summary className="cursor-pointer text-xs font-semibold text-brand">Fixer les objectifs de {label}</summary>
                <ActionForm action={saveTargets.bind(null, r.id, month)} className="mt-2 grid gap-2 sm:grid-cols-5">
                  <input name="leads" defaultValue={r.t_leads ?? ""} placeholder="Leads" className="input" /><input name="rdv" defaultValue={r.t_rdv ?? ""} placeholder="RDV" className="input" />
                  <input name="sales" defaultValue={r.t_sales ?? ""} placeholder="Ventes" className="input" /><input name="revenue" defaultValue={r.t_revenue ?? ""} placeholder="CA (DZD)" className="input" />
                </ActionForm>
              </details>
            )}
          </div>
        ))}
      </div>
      {u.role !== "commercial" && (
        <Card title={`Commissions des apporteurs d'affaires — ${label}`} className="mt-4" pad={false}>
          {partnersDue.length === 0 ? <Empty>Aucune vente apportée ce mois-ci.</Empty> : (
            <table className="w-full text-[13px]"><thead><tr><th className="th">Apporteur</th><th className="th">Ventes</th><th className="th">Commission due</th></tr></thead>
              <tbody>{partnersDue.map((p) => <tr key={p.name}><td className="td font-semibold">{p.name}</td><td className="td">{p.n}</td><td className="td">{fmtDZD(Number(p.due))}</td></tr>)}</tbody></table>
          )}
        </Card>
      )}
    </>
  );
}
