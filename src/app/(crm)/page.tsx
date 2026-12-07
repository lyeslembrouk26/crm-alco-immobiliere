import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { STAGES } from "@/lib/constants";
import { greetingNow, monthStr, todayLabel } from "@/lib/dates";
import { getBrand } from "@/lib/brand";
import { WelcomeHero } from "@/components/welcome-hero";
import { fmtDateTime, fmtM, fmtMinutes, fmtTime, pct } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { Card, HBars, Kpi, Progress, StageBadge, VBars } from "@/components/ui";
import { ActionTabs, AffluenceButton, RefreshButton } from "@/components/dashboard-client";

type Row = Record<string, unknown>;
const q = async <T extends Row>(s: ReturnType<typeof sql>) => (await db.execute(s)).rows as T[];
const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
type Item = { id: number; cid: number; name: string; label: string; at: Date };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  const { tab } = await searchParams;
  const { rules } = await getSettings();
  const scoped = u.role === "commercial";
  const mine = scoped ? sql`AND c.commercial_id = ${u.id}` : sql``;
  const live = sql`AND c.archived_at IS NULL`;
  const name = sql`upper(c.last_name) || ' ' || c.first_name`;

  const [[kpi], stages, months, sources, ranking, [cycle], visits, [waits], affluence, actions, [target]] = await Promise.all([
    q<{ today: number; same_day_lm: number; month: number; last_month: number; clients: number; cli_month: number; cli_last: number; sla: number; delay: number | null }>(sql`
      SELECT
        count(*) FILTER (WHERE c.created_at >= date_trunc('day', now()))::int AS today,
        count(*) FILTER (WHERE c.created_at >= date_trunc('day', now() - interval '1 month') AND c.created_at < date_trunc('day', now() - interval '1 month') + interval '1 day')::int AS same_day_lm,
        count(*) FILTER (WHERE c.created_at >= date_trunc('month', now()))::int AS month,
        count(*) FILTER (WHERE c.created_at >= date_trunc('month', now()) - interval '1 month' AND c.created_at < date_trunc('month', now()))::int AS last_month,
        count(*) FILTER (WHERE c.is_client)::int AS clients,
        count(*) FILTER (WHERE c.is_client AND c.converted_at >= date_trunc('month', now()))::int AS cli_month,
        count(*) FILTER (WHERE c.is_client AND c.converted_at >= date_trunc('month', now()) - interval '1 month' AND c.converted_at < date_trunc('month', now()))::int AS cli_last,
        count(*) FILTER (WHERE c.first_contact_at IS NULL AND c.stage IN ('lead','mql') AND c.archived_at IS NULL)::int AS sla,
        avg(extract(epoch FROM (c.first_contact_at - c.created_at))/60) FILTER (WHERE c.first_contact_at IS NOT NULL AND c.created_at >= now() - interval '30 day')::float AS delay
      FROM contacts c WHERE true ${mine}`),
    q<{ stage: string; n: number }>(sql`SELECT c.stage, count(*)::int n FROM contacts c WHERE true ${mine} ${live} GROUP BY c.stage`),
    q<{ m: string; n: number }>(sql`
      SELECT to_char(g.m, 'YYYY-MM') m, count(c.id)::int n
      FROM generate_series(date_trunc('month', now()) - interval '6 month', date_trunc('month', now()), interval '1 month') g(m)
      LEFT JOIN contacts c ON date_trunc('month', c.created_at) = g.m ${mine}
      GROUP BY g.m ORDER BY g.m`),
    q<{ source: string; n: number }>(sql`SELECT coalesce(nullif(c.source,''),'Non renseignée') source, count(*)::int n FROM contacts c WHERE true ${mine} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    q<{ name: string; leads: number; won: number }>(sql`
      SELECT u.name, count(c.id)::int leads, count(c.id) FILTER (WHERE c.stage IN ('reservataire','client'))::int won
      FROM users u LEFT JOIN contacts c ON c.commercial_id = u.id
      WHERE u.role = 'commercial' AND u.active GROUP BY u.id ORDER BY won DESC, leads DESC`),
    q<{ days: number | null }>(sql`
      SELECT avg(extract(epoch FROM (r.first_at - c.created_at)) / 86400)::float days
      FROM (SELECT contact_id, min(created_at) first_at FROM reservations GROUP BY contact_id) r JOIN contacts c ON c.id = r.contact_id WHERE true ${mine}`),
    q<{ id: number; contact_id: number; name: string; center: string | null; arrival_at: Date; taken_at: Date | null; departure_at: Date | null }>(sql`
      SELECT v.id, v.contact_id, ${name} AS name, sc.name AS center, v.arrival_at, v.taken_at, v.departure_at
      FROM visits v JOIN contacts c ON c.id = v.contact_id LEFT JOIN sales_centers sc ON sc.id = v.sales_center_id
      WHERE v.arrival_at >= now() - interval '7 day' ORDER BY v.arrival_at DESC LIMIT 8`),
    q<{ wait: number | null; handle: number | null; waiting: number }>(sql`
      SELECT avg(extract(epoch FROM (taken_at - arrival_at))/60) FILTER (WHERE taken_at IS NOT NULL)::float wait,
             avg(extract(epoch FROM (departure_at - coalesce(taken_at, arrival_at)))/60) FILTER (WHERE departure_at IS NOT NULL)::float handle,
             count(*) FILTER (WHERE taken_at IS NULL AND departure_at IS NULL AND arrival_at >= date_trunc('day', now()))::int waiting
      FROM visits WHERE arrival_at >= now() - interval '30 day'`),
    Promise.all([
      q<{ k: string; n: number }>(sql`SELECT to_char(g, 'DD/MM') k, (SELECT count(*) FROM visits WHERE date_trunc('day', arrival_at) = g)::int n FROM generate_series(date_trunc('day', now()) - interval '13 day', date_trunc('day', now()), interval '1 day') g ORDER BY g`),
      q<{ k: string; n: number }>(sql`SELECT 'S' || to_char(g, 'IW') k, (SELECT count(*) FROM visits WHERE date_trunc('week', arrival_at) = g)::int n FROM generate_series(date_trunc('week', now()) - interval '7 week', date_trunc('week', now()), interval '1 week') g ORDER BY g`),
      q<{ k: string; n: number }>(sql`SELECT to_char(g, 'MM/YY') k, (SELECT count(*) FROM visits WHERE date_trunc('month', arrival_at) = g)::int n FROM generate_series(date_trunc('month', now()) - interval '11 month', date_trunc('month', now()), interval '1 month') g ORDER BY g`),
      q<{ k: string; n: number }>(sql`SELECT to_char(date_trunc('year', arrival_at), 'YYYY') k, count(*)::int n FROM visits GROUP BY 1 ORDER BY 1`),
      q<{ k: string; n: number }>(sql`SELECT coalesce(u.name, 'Non renseignée') k, count(*)::int n FROM visits v LEFT JOIN users u ON u.id = v.hostess_id GROUP BY 1 ORDER BY 2 DESC`),
      q<{ k: string; n: number }>(sql`SELECT coalesce(sc.name, 'Non renseigné') k, count(*)::int n FROM visits v LEFT JOIN sales_centers sc ON sc.id = v.sales_center_id GROUP BY 1 ORDER BY 2 DESC`),
    ]),
    Promise.all([
      q<Item>(sql`SELECT t.id, c.id cid, ${name} name, t.title label, t.due_at at FROM tasks t JOIN contacts c ON c.id = t.contact_id
        WHERE NOT t.done AND t.kind = 'appel' AND t.due_at < date_trunc('day', now()) + interval '1 day' ${mine} ORDER BY t.due_at LIMIT 40`),
      q<Item>(sql`SELECT a.id, c.id cid, ${name} name, coalesce(nullif(a.notes,''), 'RDV') label, a.scheduled_at at FROM appointments a JOIN contacts c ON c.id = a.contact_id
        WHERE a.status = 'planifie' AND a.scheduled_at >= date_trunc('day', now()) AND a.scheduled_at < date_trunc('day', now()) + interval '1 day' ${mine} ORDER BY a.scheduled_at`),
      q<Item>(sql`SELECT t.id, c.id cid, ${name} name, t.title label, t.due_at at FROM tasks t JOIN contacts c ON c.id = t.contact_id
        WHERE NOT t.done AND t.due_at < now() ${mine} ORDER BY t.due_at LIMIT 40`),
      q<Item>(sql`SELECT c.id, c.id cid, ${name} name, 'Créé ' || to_char(c.created_at, 'DD/MM HH24:MI') || ' · ' || coalesce(nullif(c.source,''),'source inconnue') || ' · ' || coalesce(nullif(c.phone,''), c.email) label, c.created_at at
        FROM contacts c WHERE c.first_contact_at IS NULL AND c.stage IN ('lead','mql') ${live} ${mine} ORDER BY c.created_at LIMIT 40`),
      q<Item>(sql`SELECT c.id, c.id cid, ${name} name,
          'Manque : ' || concat_ws(', ', CASE WHEN c.email = '' THEN 'Email' END, CASE WHEN c.phone = '' THEN 'Téléphone' END,
            CASE WHEN c.stage IN ('opportunite','reservataire','client') AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.contact_id = c.id AND d.category = 'identite') THEN 'Pièce d''identité' END,
            CASE WHEN c.residence_id IS NULL THEN 'Résidence' END) label, c.updated_at at
        FROM contacts c WHERE c.stage <> 'perdu' ${live} AND (c.email = '' OR c.phone = '' OR c.residence_id IS NULL OR
          (c.stage IN ('opportunite','reservataire','client') AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.contact_id = c.id AND d.category = 'identite'))) ${mine}
        ORDER BY c.updated_at DESC LIMIT 40`),
      q<Item>(sql`SELECT r.id, c.id cid, ${name} name, r.ref || ' · lot ' || l.numero || ' — expire le ' || to_char(r.expires_at, 'DD/MM à HH24:MI') label, r.expires_at at
        FROM reservations r JOIN contacts c ON c.id = r.contact_id JOIN lots l ON l.id = r.lot_id
        WHERE r.status = 'active' AND r.type = 'option' AND r.expires_at < now() + interval '48 hour' ${mine} ORDER BY r.expires_at`),
      q<Item>(sql`SELECT r.id, c.id cid, ${name} name, r.ref || ' — réservation à transformer en vente' || CASE WHEN r.discount_status = 'en_attente' THEN ' (remise à valider)' ELSE '' END label, r.created_at at
        FROM reservations r JOIN contacts c ON c.id = r.contact_id
        WHERE r.status = 'active' AND r.type = 'reservation' ${mine} ORDER BY r.created_at LIMIT 40`),
    ]),
    scoped ? q<{ leads: number; sales: number; revenue: number; done_leads: number; done_sales: number; done_rev: number }>(sql`
      SELECT t.leads, t.sales, t.revenue,
        (SELECT count(*) FROM contacts c WHERE c.commercial_id = ${u.id} AND c.created_at >= date_trunc('month', now()))::int done_leads,
        (SELECT count(*) FROM sales s WHERE s.commercial_id = ${u.id} AND s.status <> 'desiste' AND s.created_at >= date_trunc('month', now()))::int done_sales,
        (SELECT coalesce(sum(net_price),0) FROM sales s WHERE s.commercial_id = ${u.id} AND s.status <> 'desiste' AND s.created_at >= date_trunc('month', now()))::bigint done_rev
      FROM targets t WHERE t.user_id = ${u.id} AND t.month = ${monthStr()}`) : Promise.resolve([]),
  ]);

  const totalStage = stages.reduce((a, s) => a + s.n, 0);
  const totalSrc = sources.reduce((a, s) => a + s.n, 0);
  const monthName = (m: string) => new Date(m + "-15").toLocaleDateString("fr-FR", { month: "short" });
  const [calls, rdvs, urgent, sla, missing, expiring, contracts] = actions;
  const brand = await getBrand();

  return (
    <>
      <WelcomeHero greeting={greetingNow()} name={u.name.split(/\s+/)[0]} dateLabel={todayLabel()} image={brand.loginImage || undefined} caption={brand.loginCaption}
        chips={[
          { href: "/?tab=rdv#actions", n: rdvs.length, label: "RDV aujourd'hui" },
          { href: "/?tab=calls#actions", n: calls.length, label: calls.length > 1 ? "appels à passer" : "appel à passer" },
          { href: "/?tab=urgent#actions", n: urgent.length, label: urgent.length > 1 ? "rappels en retard" : "rappel en retard", tone: "warn" },
          { href: "/?tab=sla#actions", n: sla.length, label: sla.length > 1 ? "leads à contacter" : "lead à contacter", tone: "warn" },
          { href: "/?tab=options#actions", n: expiring.length, label: expiring.length > 1 ? "options expirent sous 48 h" : "option expire sous 48 h", tone: "bad" },
        ]}>
        <RefreshButton />
      </WelcomeHero>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Prospects aujourd'hui" value={kpi.today} delta={delta(kpi.today, kpi.same_day_lm)} />
        <Kpi label="Prospects du mois" value={kpi.month} delta={delta(kpi.month, kpi.last_month)} />
        <Kpi label="Fichier clients" value={kpi.clients} delta={delta(kpi.cli_month, kpi.cli_last)} />
        <Kpi label="Leads à contacter" value={kpi.sla} tone={kpi.sla ? "warn" : undefined} hint={`Délai moyen de 1er contact : ${fmtMinutes(kpi.delay)} · objectif ${rules.slaFirstContactHours} h`} />
      </div>

      {target && (
        <Card title="Mes objectifs du mois" className="mt-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {[["Leads", target.done_leads, target.leads, false], ["Ventes", target.done_sales, target.sales, false], ["Chiffre d'affaires", Number(target.done_rev), Number(target.revenue), true]].map(([l, v, t, money]) => (
              <div key={l as string}><div className="flex justify-between text-[13px]"><span>{l as string}</span><b>{money ? fmtM(v as number) : (v as number)} / {money ? fmtM(t as number) : (t as number)}</b></div><Progress value={pct(v as number, t as number)} className="mt-1" /></div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold">Accueil & prise en charge</h3>
            <AffluenceButton data={{ jour: affluence[0], semaine: affluence[1], mois: affluence[2], annee: affluence[3], hotesse: affluence[4], center: affluence[5] }} />
          </div>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-line bg-white p-3"><div className="label">Attente moyenne</div><div className="font-serif text-2xl font-semibold text-brand-dark">{fmtMinutes(waits?.wait)}</div></div>
            <div className="rounded-lg border border-line bg-white p-3"><div className="label">Durée de prise en charge</div><div className="font-serif text-2xl font-semibold text-brand-dark">{fmtMinutes(waits?.handle)}</div></div>
            <div className="rounded-lg border border-line bg-white p-3"><div className="label">En attente maintenant</div><div className="font-serif text-2xl font-semibold text-brand-dark">{waits?.waiting ?? 0}</div></div>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-[13px]">
            <thead><tr><th className="th">Visiteur</th><th className="th">Sales center</th><th className="th">Arrivée</th><th className="th">Attente</th><th className="th">Prise en charge</th><th className="th">Départ</th></tr></thead>
            <tbody>{visits.map((v) => (
              <tr key={v.id} className="hover:bg-cream/60">
                <td className="td"><Link href={`/fiche/${v.contact_id}?tab=activites`} className="font-semibold hover:text-brand">{v.name}</Link></td>
                <td className="td">{v.center ?? "—"}</td><td className="td">{fmtDateTime(v.arrival_at)}</td>
                <td className="td">{v.taken_at ? fmtMinutes((new Date(v.taken_at).getTime() - new Date(v.arrival_at).getTime()) / 6e4) : <span className="font-semibold text-warn">En attente</span>}</td>
                <td className="td">{fmtTime(v.taken_at)}</td><td className="td">{fmtTime(v.departure_at)}</td>
              </tr>))}</tbody>
          </table>{visits.length === 0 && <p className="py-6 text-center text-sm text-muted">Aucune visite sur les 7 derniers jours.</p>}</div>
        </div>

        <div className="card p-5">
          <h3 className="mb-3 text-lg font-semibold">Étape du pipeline</h3>
          <div className="space-y-2.5">
            {STAGES.map((s) => {
              const n = stages.find((x) => x.stage === s.key)?.n ?? 0;
              return (
                <div key={s.key}><div className="flex justify-between text-[13px]"><StageBadge stage={s.key} /><span><b>{n}</b> <span className="text-muted">({pct(n, totalStage)} %)</span></span></div>
                  <div className="mt-1 h-2 rounded-full bg-line/60"><div className="h-2 rounded-full" style={{ width: `${pct(n, totalStage)}%`, background: s.color }} /></div></div>
              );
            })}
          </div>
          <div className="mt-4 rounded-lg border border-line bg-white p-3 text-[13px]">Temps de cycle moyen avant réservation : <b>{cycle?.days != null ? `${Math.round(cycle.days)} jours` : "—"}</b></div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Nouveaux leads par mois"><VBars data={months.map((m) => ({ label: monthName(m.m), value: m.n }))} height={150} /></Card>
        <Card title="Canaux & sources de prospects"><HBars rows={sources.map((s) => ({ label: s.source, value: pct(s.n, totalSrc) }))} format={(n) => `${n} %`} /></Card>
        <Card title="Classement & conversion commerciale">
          <table className="w-full text-[13px]"><thead><tr><th className="th">#</th><th className="th">Commercial</th><th className="th">Leads</th><th className="th">Conversion</th></tr></thead>
            <tbody>{ranking.map((r, i) => (
              <tr key={r.name}><td className="td font-serif text-lg text-brand-dark">{i + 1}</td><td className="td font-semibold">{r.name}</td><td className="td">{r.leads}</td><td className="td">{pct(r.won, r.leads)} %</td></tr>
            ))}</tbody></table>
        </Card>
      </div>

      <div id="actions" className="mt-4 scroll-mt-20">
        <ActionTabs key={tab ?? "default"} initial={tab} tabs={[
          { key: "calls", label: "Appels à passer", items: calls },
          { key: "rdv", label: "RDV du jour", items: rdvs },
          { key: "urgent", label: "Rappels urgents", items: urgent },
          { key: "sla", label: "Leads à contacter", items: sla, action: true },
          { key: "docs", label: "Documents manquants", items: missing, action: true },
          { key: "options", label: "Options à échéance", items: expiring },
          { key: "contracts", label: "Contrats en attente", items: contracts },
        ].filter((t) => can(u, "reserve") || !["options", "contracts"].includes(t.key)).map((t) => ({ ...t, items: t.items.map((x) => ({ ...x, at: new Date(x.at).toISOString() })) }))} />
      </div>
    </>
  );
}
