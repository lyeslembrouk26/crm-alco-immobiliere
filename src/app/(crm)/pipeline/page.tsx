import Link from "next/link";
import { aliasedTable, and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appointments, contacts, residences, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { contactOrder, contactWhere } from "@/lib/contact-query";
import { STAGES } from "@/lib/constants";
import { fmtDate, fmtDZD, fmtM, fullName, pct } from "@/lib/format";
import { getLookups } from "@/lib/services";
import { Kanban } from "@/components/kanban";
import { InlineStage } from "@/components/inline-stage";
import { Kpi, PageHeader, PriorityBadge } from "@/components/ui";

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const p = await searchParams;
  const view = p.view ?? "kanban";
  const where = contactWhere(p, u, null);
  const com = aliasedTable(users, "com");
  const [rows, lookups] = await Promise.all([
    db.select({ c: contacts, commercial: com.name, residence: residences.name }).from(contacts)
      .leftJoin(com, eq(com.id, contacts.commercialId)).leftJoin(residences, eq(residences.id, contacts.residenceId))
      .where(where).orderBy(contactOrder(p, com.name)).limit(600),
    getLookups(),
  ]);
  const ids = rows.map((r) => r.c.id);
  const rdvRows = ids.length
    ? await db.select({ contactId: appointments.contactId, n: count() }).from(appointments)
        .where(and(inArray(appointments.contactId, ids), inArray(appointments.status, ["planifie", "honore"]))).groupBy(appointments.contactId)
    : [];
  const rdvMap = new Map(rdvRows.map((r) => [r.contactId, Number(r.n)]));

  const active = rows.filter((r) => !["client", "perdu"].includes(r.c.stage));
  const proba = (s: string) => (STAGES.find((x) => x.key === s)?.proba ?? 0) / 100;
  const ca = active.reduce((a, r) => a + (r.c.budget ?? 0) * proba(r.c.stage), 0);
  const withBudget = rows.filter((r) => r.c.budget);
  const avg = withBudget.length ? withBudget.reduce((a, r) => a + (r.c.budget ?? 0), 0) / withBudget.length : 0;
  const clients = rows.filter((r) => r.c.stage === "client").length;
  const lost = rows.filter((r) => r.c.stage === "perdu").length;
  const rdvTotal = [...rdvMap.values()].reduce((a, b) => a + b, 0);
  const qs = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ ...p, ...x }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader eyebrow="Commercial" title="Pipeline Commercial" sub="Qualification visuelle et KPIs d'avancement du stock">
        <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
          {[["kanban", "Vue Kanban"], ["table", "Vue Tableau"]].map(([k, l]) => (
            <Link key={k} href={qs({ view: k })} className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${view === k ? "bg-brand text-white" : "text-muted"}`}>{l}</Link>
          ))}
        </div>
        <Link href={qs({ t: String(Date.now()) })} className="btn-secondary">↻ Rafraîchir</Link>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6 mb-5">
        <Kpi label="Prospects actifs" value={active.length} />
        <Kpi label="CA potentiel (DZD)" value={fmtM(ca)} hint="Budgets pondérés par probabilité" />
        <Kpi label="Budget moyen (DZD)" value={fmtM(avg)} />
        <Kpi label="Taux de conversion" value={`${pct(clients, rows.length)} %`} />
        <Kpi label="RDV totaux" value={rdvTotal} />
        <Kpi label="Perdus / sans suite" value={lost} />
      </div>

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-8" action="/pipeline">
        <input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={p.q} placeholder="Rechercher…" className="input lg:col-span-2" />
        <select name="residence" defaultValue={p.residence ?? ""} className="input"><option value="">Résidence</option>{lookups.residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        {u.role !== "commercial" && <select name="commercial" defaultValue={p.commercial ?? ""} className="input"><option value="">Commercial</option>{lookups.commercials.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
        <select name="priority" defaultValue={p.priority ?? ""} className="input"><option value="">Priorité</option>{["Haute", "Moyen", "Basse"].map((x) => <option key={x}>{x}</option>)}</select>
        <select name="source" defaultValue={p.source ?? ""} className="input"><option value="">Source</option>{lookups.refs.source.map((s) => <option key={s}>{s}</option>)}</select>
        <div className="flex gap-2 lg:col-span-2"><input name="bmin" defaultValue={p.bmin} placeholder="Budget min (M)" className="input" /><input name="bmax" defaultValue={p.bmax} placeholder="Budget max (M)" className="input" /></div>
        <select name="sort" defaultValue={p.sort ?? "date"} className="input lg:col-span-2">
          <option value="date">Date de création</option><option value="budget">Budget estimé</option><option value="nom">Nom</option>
          <option value="commercial">Commercial</option><option value="interaction">Dernière interaction</option><option value="score">Score</option>
        </select>
        <select name="dir" defaultValue={p.dir ?? "desc"} className="input"><option value="desc">Décroissant</option><option value="asc">Croissant</option></select>
        <button className="btn-primary">Filtrer</button>
      </form>

      {view === "kanban" ? (
        <Kanban items={rows.map(({ c, commercial }) => ({
          id: c.id, name: fullName(c), ref: c.isClient ? c.clientRef ?? c.ref : c.ref, stage: c.stage, priority: c.priority,
          phone: c.phone, budget: c.budget, commercial, rdv: rdvMap.get(c.id) ?? 0,
        }))} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead><tr><th className="th">Prospect</th><th className="th">Résidence</th><th className="th">Budget</th><th className="th">Commercial</th><th className="th">Priorité</th><th className="th">Dernière interaction</th><th className="th">Étape</th></tr></thead>
            <tbody>{rows.map(({ c, commercial, residence }) => (
              <tr key={c.id}><td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="ref">{c.ref}</div></td>
                <td className="td">{residence ?? "—"}</td><td className="td">{fmtDZD(c.budget)}</td><td className="td">{commercial ?? "—"}</td>
                <td className="td"><PriorityBadge p={c.priority} /></td><td className="td">{fmtDate(c.lastInteractionAt)}</td>
                <td className="td"><InlineStage id={c.id} stage={c.stage} /></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
