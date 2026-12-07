import Link from "next/link";
import { asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, campaigns, contacts, partners, residences, sales } from "@/db/schema";
import { savePartner, saveCampaign } from "@/app/actions/marketing";
import { requirePerm } from "@/lib/auth";
import { PARTNER_KINDS } from "@/lib/constants";
import { fmtDate, fmtDZD, fmtM, pct } from "@/lib/format";
import { getReferentials } from "@/lib/services";
import { Empty, Kpi, PageHeader, Pill, Tabs } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { ModalButton } from "@/components/reservation-actions";

export const metadata = { title: "Campagnes & apporteurs" };
const ACTIVE = ["en_cours", "signe", "acte", "livre"] as const;

export default async function CampagnesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requirePerm("manageCampaigns");
  const { tab = "campagnes" } = await searchParams;
  const [camps, parts, resList, refs, leadStats, rdvStats, saleStats, partnerLeads, partnerSales] = await Promise.all([
    db.select().from(campaigns).orderBy(desc(campaigns.startDate)),
    db.select().from(partners).orderBy(asc(partners.name)),
    db.select().from(residences), getReferentials(),
    db.select({ id: contacts.campaignId, n: count(), q: sql<number>`count(*) filter (where ${contacts.stage} in ('sql','opportunite','reservataire','client'))::int` }).from(contacts).where(isNotNull(contacts.campaignId)).groupBy(contacts.campaignId),
    db.select({ id: contacts.campaignId, n: sql<number>`count(distinct ${appointments.contactId})::int` }).from(appointments).innerJoin(contacts, eq(contacts.id, appointments.contactId)).where(isNotNull(contacts.campaignId)).groupBy(contacts.campaignId),
    db.select({ id: contacts.campaignId, n: count(), ca: sql<number>`sum(${sales.netPrice})::bigint` }).from(sales).innerJoin(contacts, eq(contacts.id, sales.contactId)).where(inArray(sales.status, [...ACTIVE])).groupBy(contacts.campaignId),
    db.select({ id: contacts.partnerId, n: count() }).from(contacts).where(isNotNull(contacts.partnerId)).groupBy(contacts.partnerId),
    db.select({ id: sales.partnerId, n: count(), ca: sql<number>`sum(${sales.netPrice})::bigint`, com: sql<number>`sum(${sales.netPrice} * ${sales.partnerCommissionPct} / 100)::bigint` }).from(sales).where(inArray(sales.status, [...ACTIVE])).groupBy(sales.partnerId),
  ]);
  const get = <T extends { id: number | null }>(list: T[], id: number) => list.find((x) => x.id === id);
  const totalBudget = camps.reduce((a, c) => a + c.budget, 0);
  const totalLeads = leadStats.reduce((a, x) => a + Number(x.n), 0);
  const totalCa = saleStats.filter((x) => x.id).reduce((a, x) => a + Number(x.ca), 0);

  const CampaignFields = ({ c }: { c?: (typeof camps)[number] }) => (<>
    <div className="sm:col-span-2"><label className="label">Nom *</label><input name="name" defaultValue={c?.name} className="input" required /></div>
    <div><label className="label">Canal</label><select name="channel" defaultValue={c?.channel} className="input"><option value="">—</option>{refs.source.map((s) => <option key={s}>{s}</option>)}</select></div>
    <div><label className="label">Résidence</label><select name="residenceId" defaultValue={c?.residenceId ?? ""} className="input"><option value="">Toutes</option>{resList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    <div><label className="label">Début</label><input type="date" name="startDate" defaultValue={c?.startDate ?? ""} className="input" /></div>
    <div><label className="label">Fin</label><input type="date" name="endDate" defaultValue={c?.endDate ?? ""} className="input" /></div>
    <div><label className="label">Budget (DZD)</label><input name="budget" defaultValue={c?.budget ?? ""} className="input" /></div>
    <div><label className="label">Code UTM (utm_campaign)</label><input name="utm" defaultValue={c?.utm} className="input" placeholder="ex. aureane-fb" /></div>
    <div><label className="label">Statut</label><select name="status" defaultValue={c?.status ?? "active"} className="input"><option value="planifiee">Planifiée</option><option value="active">Active</option><option value="terminee">Terminée</option></select></div>
    <div className="sm:col-span-2"><label className="label">Notes</label><input name="notes" defaultValue={c?.notes} className="input" /></div>
  </>);
  const PartnerFields = ({ p }: { p?: (typeof parts)[number] }) => (<>
    <div className="sm:col-span-2"><label className="label">Nom *</label><input name="name" defaultValue={p?.name} className="input" required /></div>
    <div><label className="label">Type</label><select name="kind" defaultValue={p?.kind} className="input">{PARTNER_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></div>
    <div><label className="label">Commission %</label><input name="commissionPct" defaultValue={p?.commissionPct ?? "1"} className="input" /></div>
    <div><label className="label">Téléphone</label><input name="phone" defaultValue={p?.phone} className="input" /></div>
    <div><label className="label">Email</label><input name="email" defaultValue={p?.email} className="input" /></div>
    <div><label className="label">Statut</label><select name="active" defaultValue={p?.active === false ? "off" : "on"} className="input"><option value="on">Actif</option><option value="off">Inactif</option></select></div>
    <div className="sm:col-span-2"><label className="label">Notes</label><input name="notes" defaultValue={p?.notes} className="input" /></div>
  </>);

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Campagnes & apporteurs" sub="Retour sur investissement de chaque campagne et suivi des apporteurs d'affaires">
        {tab === "campagnes" ? (
          <ModalButton label="+ Nouvelle campagne" title="Nouvelle campagne" wide><ActionForm action={saveCampaign.bind(null, null)} className="grid gap-3 sm:grid-cols-2" submit="Créer"><CampaignFields /></ActionForm></ModalButton>
        ) : (
          <ModalButton label="+ Nouvel apporteur" title="Nouvel apporteur d'affaires" wide><ActionForm action={savePartner.bind(null, null)} className="grid gap-3 sm:grid-cols-2" submit="Créer"><PartnerFields /></ActionForm></ModalButton>
        )}
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Kpi label="Budget engagé" value={fmtM(totalBudget)} />
        <Kpi label="Leads issus de campagnes" value={totalLeads} hint={totalLeads ? `CPL moyen ${fmtDZD(Math.round(totalBudget / totalLeads))}` : undefined} />
        <Kpi label="CA généré (DZD)" value={fmtM(totalCa)} />
        <Kpi label="ROI global" value={totalBudget ? `× ${Math.round(totalCa / totalBudget)}` : "—"} hint="CA signé / budget" />
      </div>
      <Tabs active={tab} tabs={[{ key: "campagnes", label: "Campagnes", count: camps.length }, { key: "apporteurs", label: "Apporteurs d'affaires", count: parts.length }]} />

      {tab === "campagnes" && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[1150px] text-[13px]">
            <thead><tr>{["Campagne", "Canal", "Période", "Budget", "Leads", "Qualifiés", "RDV", "Ventes", "CA", "Coût / lead", "Coût / vente", "ROI", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{camps.map((c) => {
              const l = get(leadStats, c.id), r = get(rdvStats, c.id), s = get(saleStats, c.id);
              const leads = Number(l?.n ?? 0), nSales = Number(s?.n ?? 0), ca = Number(s?.ca ?? 0);
              return (
                <tr key={c.id} className="hover:bg-cream/60">
                  <td className="td"><b>{c.name}</b><div className="text-[11px] text-muted">{resList.find((x) => x.id === c.residenceId)?.name ?? "Toutes résidences"}{c.utm && ` · utm ${c.utm}`}</div>
                    <Pill color={c.status === "active" ? "#2F6F5A" : c.status === "planifiee" ? "#3B6FB6" : "#8A8580"}>{c.status === "active" ? "Active" : c.status === "planifiee" ? "Planifiée" : "Terminée"}</Pill></td>
                  <td className="td">{c.channel || "—"}</td><td className="td whitespace-nowrap">{fmtDate(c.startDate)} → {fmtDate(c.endDate)}</td>
                  <td className="td whitespace-nowrap">{fmtDZD(c.budget)}</td>
                  <td className="td"><Link href={`/prospects?campaign=${c.id}`} className="font-semibold text-brand">{leads}</Link></td>
                  <td className="td">{Number(l?.q ?? 0)} <span className="text-[11px] text-muted">({pct(Number(l?.q ?? 0), leads)} %)</span></td>
                  <td className="td">{Number(r?.n ?? 0)}</td><td className="td font-semibold">{nSales}</td><td className="td whitespace-nowrap">{fmtM(ca)}</td>
                  <td className="td whitespace-nowrap">{leads ? fmtDZD(Math.round(c.budget / leads)) : "—"}</td>
                  <td className="td whitespace-nowrap">{nSales ? fmtDZD(Math.round(c.budget / nSales)) : "—"}</td>
                  <td className={`td font-semibold ${ca > c.budget ? "text-ok" : "text-muted"}`}>{c.budget ? `× ${(ca / c.budget).toFixed(0)}` : "—"}</td>
                  <td className="td"><ModalButton label="Modifier" title={c.name} wide className="btn-secondary btn-sm"><ActionForm action={saveCampaign.bind(null, c.id)} className="grid gap-3 sm:grid-cols-2"><CampaignFields c={c} /></ActionForm></ModalButton></td>
                </tr>
              );
            })}</tbody>
          </table>
          {camps.length === 0 && <Empty>Aucune campagne.</Empty>}
          <p className="border-t border-line px-5 py-3 text-xs text-muted">Astuce : ajoutez <code>utm_campaign</code> aux liens de vos publicités ; le site transmet ce code à l'API et le lead est rattaché à la campagne automatiquement.</p>
        </div>
      )}

      {tab === "apporteurs" && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead><tr>{["Apporteur", "Type", "Contact", "Commission", "Leads apportés", "Ventes", "CA", "Commission due", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{parts.map((p) => {
              const l = get(partnerLeads, p.id), s = get(partnerSales, p.id);
              return (
                <tr key={p.id} className={p.active ? "" : "opacity-60"}>
                  <td className="td font-semibold">{p.name}</td><td className="td">{PARTNER_KINDS.find((k) => k.key === p.kind)?.label}</td>
                  <td className="td">{p.phone}<div className="text-[11px] text-muted">{p.email}</div></td><td className="td">{Number(p.commissionPct)} %</td>
                  <td className="td"><Link href={`/prospects?partner=${p.id}`} className="font-semibold text-brand">{Number(l?.n ?? 0)}</Link></td>
                  <td className="td">{Number(s?.n ?? 0)}</td><td className="td">{fmtM(Number(s?.ca ?? 0))}</td><td className="td font-semibold">{fmtDZD(Number(s?.com ?? 0))}</td>
                  <td className="td"><ModalButton label="Modifier" title={p.name} wide className="btn-secondary btn-sm"><ActionForm action={savePartner.bind(null, p.id)} className="grid gap-3 sm:grid-cols-2"><PartnerFields p={p} /></ActionForm></ModalButton></td>
                </tr>
              );
            })}</tbody>
          </table>
          {parts.length === 0 && <Empty>Aucun apporteur d'affaires.</Empty>}
        </div>
      )}
    </>
  );
}
