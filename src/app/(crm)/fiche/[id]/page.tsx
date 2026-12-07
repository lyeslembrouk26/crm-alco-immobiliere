import { parseId } from "@/lib/params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, gte, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activities, appointments, campaigns, contacts, documents, lots, partners, projects, residences, salesCenters, sales, tasks, templates, tickets, users,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDateTime, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getLookups } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { computeVerdicts } from "@/lib/stock";
import { suggestNext } from "@/lib/suggestions";
import { Avatar, PriorityBadge, ScoreBadge, StageBadge } from "@/components/ui";
import { HeaderControls, MoreMenu, QuickActions } from "@/components/fiche/client";
import { TabInfo } from "./tab-info";
import { TabActivites, TabAudit, TabDocuments, TabRdv, TabTaches, TabTimeline } from "./tab-suivi";
import { TabFinancement, TabSav, TabScore, TabVentes } from "./tab-business";

const TABS = [
  ["info", "Informations"], ["timeline", "Timeline"], ["activites", "Activités & Notes"], ["documents", "Documents"],
  ["taches", "Tâches & Relances"], ["rdv", "RDV"], ["ventes", "Réservations & Ventes"], ["financement", "Financement"],
  ["sav", "SAV"], ["audit", "Audit Étapes"], ["score", "Score Commercial"],
] as const;

export default async function FichePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const id = parseId((await params).id);
  if (!id) notFound();
  const sp = await searchParams;
  const tab = sp.tab ?? "info";
  if (!id) notFound();
  const [c] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!c) notFound();
  if (!can(u, "seeAllContacts") && c.commercialId && c.commercialId !== u.id) {
    return <div className="card p-10 text-center">Cette fiche est attribuée à un autre commercial.</div>;
  }

  const [lookups, settings, [primary], allLots, allRes, docs, counts, nextRdv, openTasks, tpls, [camp], [partner], [com], dups, [{ nSales }], [{ nTickets }]] = await Promise.all([
    getLookups(), getSettings(),
    db.select().from(projects).where(eq(projects.contactId, id)).orderBy(desc(projects.isPrimary), asc(projects.id)).limit(1),
    db.select().from(lots), db.select().from(residences),
    db.select({ category: documents.category }).from(documents).where(eq(documents.contactId, id)),
    db.select({ type: activities.type, n: count() }).from(activities).where(eq(activities.contactId, id)).groupBy(activities.type),
    db.select({ at: appointments.scheduledAt, center: salesCenters.name, address: salesCenters.address, maps: salesCenters.mapsUrl }).from(appointments)
      .leftJoin(salesCenters, eq(salesCenters.id, appointments.salesCenterId))
      .where(and(eq(appointments.contactId, id), eq(appointments.status, "planifie"), gte(appointments.scheduledAt, new Date()))).orderBy(asc(appointments.scheduledAt)).limit(1),
    db.select({ n: count() }).from(tasks).where(and(eq(tasks.contactId, id), eq(tasks.done, false))),
    db.select().from(templates).where(eq(templates.active, true)).orderBy(asc(templates.name)),
    c.campaignId ? db.select().from(campaigns).where(eq(campaigns.id, c.campaignId)) : Promise.resolve([]),
    c.partnerId ? db.select().from(partners).where(eq(partners.id, c.partnerId)) : Promise.resolve([]),
    c.commercialId ? db.select().from(users).where(eq(users.id, c.commercialId)) : Promise.resolve([]),
    db.select({ id: contacts.id, ref: contacts.ref, lastName: contacts.lastName, firstName: contacts.firstName, phone: contacts.phone }).from(contacts)
      .where(and(ne(contacts.id, id), or(
        and(ilike(contacts.lastName, c.lastName), c.firstName ? ilike(contacts.firstName, c.firstName) : sql`false`),
        c.phone2 ? eq(contacts.phoneNorm, c.phone2.replace(/\D/g, "")) : sql`false`,
        c.email ? ilike(contacts.email, c.email) : sql`false`,
      ))).limit(5),
    db.select({ nSales: count() }).from(sales).where(eq(sales.contactId, id)),
    db.select({ nTickets: count() }).from(tickets).where(and(eq(tickets.contactId, id), inArray(tickets.status, ["ouvert", "en_cours", "en_attente"]))),
  ]);
  const v = computeVerdicts(primary, allLots, allRes);
  const daysSince = Math.floor((Date.now() - new Date(c.lastInteractionAt ?? c.createdAt).getTime()) / 864e5);
  const suggestions = suggestNext(c, v, { docs: docs.map((d) => d.category), nextRdv: nextRdv[0]?.at, openTasks: Number(openTasks[0]?.n ?? 0), daysSinceContact: daysSince });
  const n = (t: string) => Number(counts.find((x) => x.type === t)?.n ?? 0);
  const res = allRes.find((r) => r.id === (primary?.residenceId ?? c.residenceId));
  const center = lookups.salesCenters.find((s) => s.id === res?.salesCenterId) ?? lookups.salesCenters[0];
  const co = settings.company;
  const vars: Record<string, string> = {
    civilite: c.civility, prenom: c.firstName || c.lastName, nom: c.lastName.toUpperCase(), nom_complet: fullName(c), ref: c.ref,
    residence: res?.name ?? "", typologie: primary?.typology ?? "", commercial: com?.name ?? u.name, commercial_tel: com?.phone || co.phone,
    sales_center: nextRdv[0]?.center ?? center?.name ?? "", adresse_sales_center: nextRdv[0]?.address ?? center?.address ?? "",
    lien_maps: nextRdv[0]?.maps ?? center?.mapsUrl ?? "", date_rdv: nextRdv[0] ? fmtDateTime(nextRdv[0].at) : "",
    societe: co.name, telephone_societe: co.phone, site_web: co.website,
  };
  const resName = (rid: number) => allRes.find((r) => r.id === rid)?.name ?? "";
  const freeLots = allLots.filter((l) => l.status === "libre").map((l) => ({ id: l.id, residenceId: l.residenceId, price: l.price, label: `${resName(l.residenceId)}-${l.typology}-${l.numero}` }));
  const tabCounts: Record<string, number> = { ventes: Number(nSales), sav: Number(nTickets), taches: Number(openTasks[0]?.n ?? 0) };

  return (
    <>
      <Link href={c.isClient ? "/clients" : "/prospects"} className="text-sm text-muted hover:text-ink">← Retour à la liste</Link>
      {c.archivedAt && <div className="mt-3 rounded-lg bg-warn/10 px-4 py-2 text-sm text-warn">Fiche archivée — elle n'apparaît plus dans les listes et le pipeline.</div>}

      <div className="card relative mt-3 overflow-hidden p-5">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-center gap-4">
            <Avatar name={c.lastName} size={58} />
            <div>
              <h1 className="text-3xl font-semibold leading-tight">{c.civility && <span className="mr-1.5 text-xl font-medium text-muted">{c.civility}</span>}{fullName(c)}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="ref">{c.isClient && c.clientRef ? `${c.clientRef} · ${c.ref}` : c.ref}</span>
                <ScoreBadge score={c.score} level={c.scoreLevel} /><StageBadge stage={c.stage} /><PriorityBadge p={c.priority} />
                {c.webLabel && <span className="badge bg-black/5">{c.webLabel}</span>}
                {camp && <span className="badge bg-[#3B6FB6]/10 text-[#3B6FB6]">📣 {camp.name}</span>}
                {partner && <span className="badge bg-sand/30 text-[#7a6436]">🤝 {partner.name}</span>}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-muted">
                <span>{c.phone || "—"}{c.phone2 && ` · ${c.phone2}`}</span><span>{c.email || "—"}</span>
                <span title="Consentements">{c.consentWhatsapp ? "✅" : "⛔"} WhatsApp · {c.consentEmail ? "✅" : "⛔"} Email · {c.consentSms ? "✅" : "⛔"} SMS</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <HeaderControls id={id} stage={c.stage} commercialId={c.commercialId} commercials={lookups.commercials} canAssign={can(u, "assignContacts")} isClient={c.isClient} />
            <MoreMenu id={id} archived={!!c.archivedAt} canMerge={can(u, "mergeContacts")} canAnonymize={can(u, "anonymize")}
              duplicates={dups.map((d) => ({ id: d.id, label: `${fullName(d)} — ${d.ref}${d.phone ? ` · ${d.phone}` : ""}` }))}
              residences={lookups.residences} typologies={lookups.refs.typologie} freeLots={freeLots}
              defaults={{ residenceId: primary?.residenceId ?? null, typology: primary?.typology ?? "", budget: c.budget, rate: settings.rules.defaultRate, years: settings.rules.defaultYears, validity: settings.rules.proposalValidityDays }} />
          </div>
        </div>
        <div className="mt-5">
          <QuickActions id={id} phone={c.phone} email={c.email} name={fullName(c)} hasWelcome={!!c.welcomeMailSentAt}
            templates={tpls.map((t) => ({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body }))} vars={vars}
            consent={{ whatsapp: c.consentWhatsapp, email: c.consentEmail, sms: c.consentSms }} />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h3 className="mb-3 text-lg font-semibold">✨ IA Suggestions</h3>
          <ul className="space-y-2">
            {suggestions.map((s, i) => (
              <li key={i} className={`rounded-lg px-3 py-2 text-[13px] ${s.tone === "warn" ? "bg-warn/10" : s.tone === "ok" ? "bg-ok/10" : "bg-[#3B6FB6]/10"}`}>{s.text}</li>
            ))}
          </ul>
        </div>
        <div className="card p-5">
          <h3 className="mb-3 text-lg font-semibold">Statistiques activités</h3>
          <div className="grid grid-cols-5 gap-2 text-center">
            {[["Appels", n("appel")], ["Emails", n("email")], ["WhatsApp", n("whatsapp") + n("position") + n("sms")], ["Doléances", n("doleance") + n("reclamation")], ["Docs", docs.length]].map(([l, x]) => (
              <div key={l} className="rounded-lg border border-line bg-white py-2"><div className="font-serif text-2xl font-semibold text-brand-dark">{x}</div><div className="text-[10px] text-muted">{l}</div></div>
            ))}
          </div>
          <div className="mt-3 text-xs text-muted">
            Dernière interaction : {fmtDateTime(c.lastInteractionAt)}<br />
            Premier contact : {c.firstContactAt ? fmtDateTime(c.firstContactAt) : <b className="text-warn">jamais contacté</b>} · Commercial : {com?.name ?? "non attribué"}
          </div>
        </div>
      </div>

      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`?tab=${k}`} className={`tab ${tab === k ? "tab-active" : ""}`}>
            {l}{tabCounts[k] ? <span className="ml-1.5 rounded-full bg-brand px-1.5 py-px text-[10px] text-white">{tabCounts[k]}</span> : null}
          </Link>
        ))}
      </div>
      <div className="mt-4">
        {tab === "info" && <TabInfo c={c} u={u} edit={!!sp.edit} newProject={sp.newproject === "1"} lookups={lookups} lots={allLots} residences={allRes} duplicates={dups} />}
        {tab === "timeline" && <TabTimeline id={id} />}
        {tab === "activites" && <TabActivites c={c} centers={lookups.salesCenters} />}
        {tab === "documents" && <TabDocuments id={id} />}
        {tab === "taches" && <TabTaches id={id} />}
        {tab === "rdv" && <TabRdv id={id} centers={lookups.salesCenters} />}
        {tab === "ventes" && <TabVentes c={c} u={u} />}
        {tab === "financement" && <TabFinancement c={c} price={v.minPrice ?? primary?.budget ?? 0} rules={settings.rules} />}
        {tab === "sav" && <TabSav c={c} u={u} refs={lookups.refs} team={lookups.team} />}
        {tab === "audit" && <TabAudit id={id} />}
        {tab === "score" && <TabScore c={c} u={u} residences={lookups.residences} freeLots={freeLots} primaryResidenceId={primary?.residenceId ?? null} optionDays={settings.rules.optionDays} />}
      </div>
    </>
  );
}
