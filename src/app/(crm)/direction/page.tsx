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

const PIPE = [...STAGE_ORDER, "perdu"];
type TeamRow = {
  id: number; name: string; role: string; portfolio: number; worked: number; dormant: number; advanced: number; hot: number; acts: number; rdv: number; ventes: number;
  late: number; tasksDue: number; secs: number; days: number; today: number; lastSeen: string | null; [k: `st_${string}`]: number;
};
/**
 * Score de performance commerciale (sur 100) :
 * connexion (15) · prospects traités (20) · activités saisies par jour connecté (20) · avancement du portefeuille SQL et au-delà (20)
 * · rendez-vous et ventes (15) · rappels tenus à temps (10).
 */
function scoreCommercial(t: TeamRow) {
  const hoursPerDay = t.days ? t.secs / 3600 / t.days : 0;
  const parts = {
    connexion: Math.min(15, (hoursPerDay / 6) * 15),
    traitement: t.portfolio ? (t.worked / t.portfolio) * 20 : 0,
    activite: Math.min(20, ((t.days ? t.acts / t.days : 0) / 10) * 20),
    avancement: t.portfolio ? Math.min(20, ((t.advanced / t.portfolio) / 0.15) * 20) : 0,
    resultats: Math.min(15, t.rdv * 1.5 + t.ventes * 5),
    rappels: t.tasksDue ? Math.max(0, 10 * (1 - t.late / t.tasksDue)) : t.late ? 0 : 10,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  return { score, hoursPerDay, parts };
}
const scoreTone = (n: number) => (n >= 70 ? "#2F6F5A" : n >= 45 ? "#B07A1F" : "#B2453A");
type R = Record<string, unknown>;
const q = async <T extends R>(s: ReturnType<typeof sql>) => (await db.execute(s)).rows as T[];

export default async function DirectionPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requirePerm("viewDirection");
  const { period = "year" } = await searchParams;
  const today = todayStr();
  const from = period === "month" ? `${monthStr()}-01` : period === "12m" ? `${monthStr(-11)}-01` : `${today.slice(0, 4)}-01-01`;
  const ACTIVE = sql`('en_cours','signe','acte','livre')`;

  const [[k], months, cashMonths, byRes, perf, bySource, lost, funnel, [m2], team, [hb]] = await Promise.all([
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
    q<TeamRow>(sql`
      SELECT u.id, u.name, u.role,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.stage <> 'perdu')::int portfolio,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.stage <> 'perdu' AND c.last_interaction_at IS NOT NULL)::int worked,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.stage NOT IN ('perdu','client') AND (c.last_interaction_at IS NULL OR c.last_interaction_at < now() - interval '30 days'))::int dormant,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.stage IN ('sql','opportunite','reservataire','client'))::int advanced,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.temperature = 'chaud' AND c.stage <> 'perdu')::int hot,
        ${sql.raw(PIPE.map((st) => `(SELECT count(*) FROM contacts c WHERE c.commercial_id = u.id AND c.archived_at IS NULL AND c.stage = '${st}')::int "st_${st}"`).join(", "))},
        (SELECT count(*) FROM activities a WHERE a.user_id = u.id AND a.created_at >= ${from})::int acts,
        (SELECT count(*) FROM appointments a WHERE a.user_id = u.id AND a.scheduled_at >= ${from} AND a.status <> 'annule')::int rdv,
        (SELECT count(*) FROM sales s WHERE s.commercial_id = u.id AND s.created_at >= ${from} AND s.status IN ${ACTIVE})::int ventes,
        (SELECT count(*) FROM tasks t WHERE t.assigned_to_id = u.id AND NOT t.done AND t.due_at < now())::int late,
        (SELECT count(*) FROM tasks t WHERE t.assigned_to_id = u.id AND (t.done OR t.due_at < now()) AND t.created_at >= ${from})::int "tasksDue",
        (SELECT coalesce(sum(seconds),0) FROM user_activity x WHERE x.user_id = u.id AND x.day >= ${from})::int secs,
        (SELECT count(*) FROM user_activity x WHERE x.user_id = u.id AND x.day >= ${from} AND x.seconds >= 300)::int days,
        (SELECT coalesce(sum(seconds),0) FROM user_activity x WHERE x.user_id = u.id AND x.day = current_date)::int today,
        (SELECT max(last_seen) FROM user_activity x WHERE x.user_id = u.id) "lastSeen"
      FROM users u WHERE u.active AND (u.role = 'commercial' OR EXISTS (SELECT 1 FROM contacts c WHERE c.commercial_id = u.id))
      ORDER BY u.name`),
    q<{ unassigned: number; untouched: number; dormant: number; hot: number; whatsapp: number; perdu: number }>(sql`
      SELECT count(*) FILTER (WHERE commercial_id IS NULL AND stage <> 'perdu')::int unassigned,
        count(*) FILTER (WHERE last_interaction_at IS NULL AND stage NOT IN ('perdu','client'))::int untouched,
        count(*) FILTER (WHERE last_interaction_at < now() - interval '30 days' AND stage NOT IN ('perdu','client'))::int dormant,
        count(*) FILTER (WHERE temperature = 'chaud' AND stage NOT IN ('perdu','client'))::int hot,
        count(*) FILTER (WHERE source = 'WhatsApp')::int whatsapp,
        count(*) FILTER (WHERE stage = 'perdu')::int perdu
      FROM contacts WHERE archived_at IS NULL`),
  ]);
  const scored = team.map((t) => ({ ...t, ...scoreCommercial(t) })).sort((a, b) => b.score - a.score);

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

      <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Leads non affectés" value={String(hb.unassigned)} tone={hb.unassigned ? "warn" : undefined} />
        <Kpi label="Jamais contactés" value={String(hb.untouched)} tone={hb.untouched ? "bad" : undefined} />
        <Kpi label="Inactifs > 30 jours" value={String(hb.dormant)} tone={hb.dormant ? "warn" : undefined} />
        <Kpi label="Prospects chauds" value={String(hb.hot)} />
        <Kpi label="Leads WhatsApp" value={String(hb.whatsapp)} />
        <Kpi label="Perdus" value={String(hb.perdu)} />
      </div>

      <Card title="Scoring des commerciaux — connexion, activité et performance" className="mt-4" pad={false}
        action={<span className="px-5 text-[11px] text-muted">Période sélectionnée · connexion mesurée tant que le CRM est ouvert à l&apos;écran</span>}>
        <div className="overflow-x-auto"><table className="w-full min-w-[1300px] text-[13px]">
          <thead><tr>{["Commercial", "Score /100", "Connexion moy. / jour", "Aujourd'hui", "Jours connectés", "Portefeuille", "Traités", "Inactifs > 30 j", "Chauds", "Activités", "RDV", "Ventes", "Rappels en retard", "Dernière connexion"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{scored.map((t) => (
            <tr key={t.id}>
              <td className="td font-semibold">{t.name}</td>
              <td className="td w-40"><div className="flex items-center gap-2"><b style={{ color: scoreTone(t.score) }}>{t.score}</b><div className="flex-1"><Progress value={t.score} /></div></div>
                <div className="mt-0.5 text-[10px] text-muted" title="connexion · traitement · activité · avancement · résultats · rappels">{Object.values(t.parts).map((v) => Math.round(v)).join(" · ")}</div></td>
              <td className="td whitespace-nowrap font-semibold">{fmtDuration(t.hoursPerDay * 3600)}</td>
              <td className="td whitespace-nowrap">{fmtDuration(t.today)}</td>
              <td className="td">{t.days}</td>
              <td className="td">{t.portfolio}</td>
              <td className="td">{pct(t.worked, t.portfolio)} %</td>
              <td className={`td ${t.dormant ? "font-semibold text-warn" : ""}`}>{t.dormant}</td>
              <td className="td">{t.hot}</td>
              <td className="td">{t.acts}</td>
              <td className="td">{t.rdv}</td>
              <td className="td">{t.ventes}</td>
              <td className={`td ${t.late ? "font-semibold text-bad" : ""}`}>{t.late}</td>
              <td className="td whitespace-nowrap text-muted">{t.lastSeen ? new Date(t.lastSeen).toLocaleString("fr-FR", { timeZone: "Africa/Algiers", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais"}</td>
            </tr>
          ))}</tbody></table></div>
        <p className="px-5 pb-4 pt-2 text-[11px] text-muted">Score : connexion 15 (objectif 6 h/jour) · prospects traités 20 · activités saisies 20 (objectif 10 par jour connecté) · portefeuille au stade SQL ou au-delà 20 (objectif 15 %) · RDV et ventes 15 · rappels tenus 10.</p>
      </Card>

      <Card title="Portefeuille par commercial et par étape du pipeline" className="mt-4" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
          <thead><tr><th className="th">Commercial</th>{PIPE.map((st) => <th key={st} className="th">{STAGES.find((x) => x.key === st)?.label}</th>)}<th className="th">Total</th></tr></thead>
          <tbody>{team.map((t) => (
            <tr key={t.id}><td className="td font-semibold">{t.name}</td>{PIPE.map((st) => <td key={st} className="td">{t[`st_${st}`] || "—"}</td>)}
              <td className="td font-semibold">{PIPE.reduce((a, st) => a + (t[`st_${st}`] ?? 0), 0)}</td></tr>
          ))}</tbody></table></div>
      </Card>
    </>
  );
}

function fmtDuration(sec: number) {
  if (!sec) return "—";
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}
