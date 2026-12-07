import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, residences as residencesT, waitlist, type Contact, type Lot, type Residence, type User } from "@/db/schema";
import { saveProfile, saveProject } from "@/app/actions/fiche";
import { CIVILITIES, FAMILY, FINANCINGS, HORIZONS, LOST_REASONS, TEMPERATURES } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { getLookups } from "@/lib/services";
import { computeVerdicts } from "@/lib/stock";
import { VerdictBadge } from "@/components/ui";
import { Block, Row, Section } from "@/components/fiche/blocks";
import { ActionForm, CriteriaFields, ProjectButtons } from "@/components/fiche/client";
import { WaitlistActions } from "@/components/waitlist-actions";

const lbl = (list: { key: string; label: string }[], k: string) => list.find((x) => x.key === k)?.label ?? (k || "—");
type Lookups = Awaited<ReturnType<typeof getLookups>>;

export async function TabInfo({ c, u, edit, newProject, lookups, lots, residences, duplicates }: {
  c: Contact; u: User; edit: boolean; newProject: boolean; lookups: Lookups; lots: Lot[]; residences: Residence[];
  duplicates: { id: number; ref: string; lastName: string; firstName: string }[];
}) {
  const [projs, waits] = await Promise.all([
    db.select().from(projects).where(eq(projects.contactId, c.id)).orderBy(desc(projects.isPrimary), asc(projects.id)),
    db.select({ w: waitlist, res: residencesT.name }).from(waitlist).leftJoin(residencesT, eq(residencesT.id, waitlist.residenceId)).where(eq(waitlist.contactId, c.id)).orderBy(desc(waitlist.createdAt)),
  ]);
  const primary = projs.find((p) => p.isPrimary) ?? projs[0];
  const v = computeVerdicts(primary, lots, residences);
  const resName = (rid?: number | null) => residences.find((r) => r.id === rid)?.name ?? "—";
  const camp = lookups.campaigns.find((x) => x.id === c.campaignId);
  const partner = lookups.partners.find((x) => x.id === c.partnerId);

  if (!edit) return (
    <>
      <div className="mb-3 flex justify-end"><Link href="?tab=info&edit=1" className="btn-secondary">✏️ Modifier la fiche</Link></div>
      {duplicates.length > 0 && can(u, "mergeContacts") && (
        <div className="mb-4 rounded-xl border border-warn/40 bg-warn/5 p-4 text-[13px]">
          <b className="text-warn">Doublons potentiels :</b>{" "}
          {duplicates.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link href={`/fiche/${d.id}`} className="font-semibold text-brand underline">{fullName(d)} ({d.ref})</Link></span>)}
          <span className="text-muted"> — fusionnez-les depuis le menu « Plus ».</span>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Profil">
          <Row k="Nom">{[c.civility, fullName(c)].filter(Boolean).join(" ")}</Row><Row k="Téléphone">{[c.phone, c.phone2].filter(Boolean).join(" · ")}</Row>
          <Row k="Email">{c.email}</Row><Row k="Adresse">{c.address}</Row>
          <Row k="Profession">{[c.activity, c.employer].filter(Boolean).join(" — ")}</Row><Row k="Situation familiale">{c.familySituation}</Row>
          <Row k="Persona">{c.persona}</Row><Row k="Statut">{c.status}</Row>
        </Block>
        <Block title="Projet immobilier">
          <Row k="Type de bien">{primary?.propertyType}</Row>
          <Row k="Résidence"><span className="mr-2">{resName(primary?.residenceId)}</span><VerdictBadge v={v.residence} /></Row>
          <Row k="Typologie"><span className="mr-2">{primary?.typology || "—"}</span><VerdictBadge v={v.typologie} /></Row>
          <Row k="Localisation"><span className="mr-2">{primary?.location || "—"}</span><VerdictBadge v={v.localisation} /></Row>
          <Row k="Budget"><span className="mr-2">{primary?.budget ? (primary.budget / 1e6).toLocaleString("fr-FR") + " M DZD" : "—"}</span><VerdictBadge v={v.budget} /></Row>
          <Row k="Autres critères">{primary?.otherCriteria}</Row>
          <Row k="Stock correspondant">{v.stockLine}{v.minPrice ? ` · dès ${fmtDZD(v.minPrice)}` : ""}</Row>
        </Block>
        <Block title="Intention">
          <Row k="Horizon d'achat">{lbl(HORIZONS, c.purchaseHorizon)}</Row><Row k="Financement">{lbl(FINANCINGS, c.financing)}</Row>
          <Row k="Revenu mensuel du foyer">{c.monthlyIncome ? fmtDZD(c.monthlyIncome) : "—"}</Row>
          <Row k="Priorité calculée">{c.score} pts · {c.priority}</Row><Row k="Température">{lbl(TEMPERATURES, c.temperature)}</Row>
          <Row k="Source">{c.source}</Row><Row k="Campagne">{camp?.name}</Row><Row k="Apporteur d'affaires">{partner?.name}</Row>
          {c.stage === "perdu" && <Row k="Motif de perte">{c.lostReason}</Row>}
        </Block>
        <Block title="Identité (contrat) & consentements">
          <Row k="Date de naissance">{c.birthDate ? fmtDate(c.birthDate) : "—"}</Row><Row k="Lieu de naissance">{c.birthPlace}</Row>
          <Row k="Nationalité">{c.nationality}</Row><Row k="N° pièce d'identité">{c.idNumber}</Row>
          <Row k="Consentements">{[c.consentWhatsapp && "WhatsApp", c.consentEmail && "Email", c.consentSms && "SMS"].filter(Boolean).join(", ") || "Aucun"}</Row>
          <Row k="Recueillis le">{c.consentAt ? fmtDateTime(c.consentAt) : "—"}</Row>
        </Block>
        <Block title="Données historiques importées">
          <Row k="Réf historique">{c.histRef}</Row><Row k="Type de client">{c.histClientType}</Row><Row k="Situation">{c.histSituation}</Row>
          <Row k="Revenu mensuel">{c.histIncome}</Row><Row k="Commune / wilaya">{c.histCommune}</Row><Row k="Commercial historique">{c.histCommercial}</Row>
        </Block>
        <Block title="Liste d'attente">
          {waits.length === 0 ? <p className="text-sm text-muted">Pas d'inscription. Utilisez « Plus → Ajouter en liste d'attente » quand le stock ne répond pas au besoin.</p> :
            waits.map(({ w, res }) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/50 pb-2 last:border-0">
                <span>{res ?? "Toutes résidences"} · {w.typology || "toutes typologies"}{w.budgetMax ? ` · ≤ ${fmtDZD(w.budgetMax)}` : ""}
                  <span className="ml-2 text-xs text-muted">{w.status === "notifie" ? `notifié le ${fmtDate(w.notifiedAt)}` : w.status}</span></span>
                <WaitlistActions id={w.id} status={w.status} />
              </div>
            ))}
        </Block>
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      <ActionForm action={saveProfile.bind(null, c.id)} className="space-y-4" submit="Sauvegarder" cancel={<Link href="?tab=info" className="btn-secondary">Annuler</Link>}>
        <Section title="Profil" help="Qui est le client : identité, coordonnées et situation.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid grid-cols-[86px_1fr] gap-2">
              <div><label className="label">Civilité</label><select name="civility" defaultValue={c.civility} className="input"><option value="">—</option>{CIVILITIES.map((x) => <option key={x}>{x}</option>)}</select></div>
              <div><label className="label">Nom *</label><input name="lastName" defaultValue={c.lastName} className="input" required /></div>
            </div>
            <div><label className="label">Prénom</label><input name="firstName" defaultValue={c.firstName} className="input" /></div>
            <div><label className="label">Téléphone</label><input name="phone" defaultValue={c.phone} className="input" /></div>
            <div><label className="label">Téléphone 2</label><input name="phone2" defaultValue={c.phone2} className="input" /></div>
            <div><label className="label">Email</label><input name="email" type="email" defaultValue={c.email} className="input" /></div>
            <div className="lg:col-span-3"><label className="label">Adresse</label><input name="address" defaultValue={c.address} className="input" /></div>
            <div><label className="label">Profession</label><input name="activity" defaultValue={c.activity} className="input" /></div>
            <div><label className="label">Employeur</label><input name="employer" defaultValue={c.employer} className="input" /></div>
            <div><label className="label">Situation familiale</label><select name="familySituation" defaultValue={c.familySituation} className="input"><option value="">—</option>{FAMILY.map((f) => <option key={f}>{f}</option>)}</select></div>
            <div><label className="label">Persona</label><select name="persona" defaultValue={c.persona} className="input"><option value="">—</option>{lookups.refs.persona.map((p) => <option key={p}>{p}</option>)}</select></div>
            <div><label className="label">Statut</label><select name="status" defaultValue={c.status} className="input">{["Actif", "Injoignable", "En attente", "Inactif"].map((s) => <option key={s}>{s}</option>)}</select></div>
          </div>
        </Section>
        <Section title="Identité" help="Informations nécessaires au contrat de réservation et de vente sur plan.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><label className="label">Date de naissance</label><input type="date" name="birthDate" defaultValue={c.birthDate ?? ""} className="input" /></div>
            <div><label className="label">Lieu de naissance</label><input name="birthPlace" defaultValue={c.birthPlace} className="input" /></div>
            <div><label className="label">Nationalité</label><input name="nationality" defaultValue={c.nationality || "Algérienne"} className="input" /></div>
            <div><label className="label">N° CNI / passeport</label><input name="idNumber" defaultValue={c.idNumber} className="input" /></div>
          </div>
        </Section>
        <Section title="Intention" help="Quand et comment le client compte acheter : c'est ce qui pèse le plus dans la priorité.">
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">Horizon d'achat</label><select name="purchaseHorizon" defaultValue={c.purchaseHorizon} className="input"><option value="">—</option>{HORIZONS.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}</select></div>
            <div><label className="label">Financement</label><select name="financing" defaultValue={c.financing} className="input">{FINANCINGS.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}</select></div>
            <div><label className="label">Revenu mensuel du foyer (DZD)</label><input name="monthlyIncome" defaultValue={c.monthlyIncome ?? ""} className="input" /></div>
          </div>
        </Section>
        <Section title="Suivi" help="D'où vient le contact, à quel point il est chaud, et pourquoi il a été perdu le cas échéant.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div><label className="label">Source</label><select name="source" defaultValue={c.source} className="input"><option value="">—</option>{lookups.refs.source.map((s) => <option key={s}>{s}</option>)}</select></div>
            <div><label className="label">Campagne</label><select name="campaignId" defaultValue={c.campaignId ?? ""} className="input"><option value="">—</option>{lookups.campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            <div><label className="label">Apporteur d'affaires</label><select name="partnerId" defaultValue={c.partnerId ?? ""} className="input"><option value="">—</option>{lookups.partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            <div><label className="label">Température</label><select name="temperature" defaultValue={c.temperature} className="input">{TEMPERATURES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></div>
            <div><label className="label">Motif de perte</label><select name="lostReason" defaultValue={c.lostReason} className="input"><option value="">—</option>{LOST_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
          </div>
        </Section>
        <Section title="Consentements (loi 18-07)" help="Cochez uniquement les canaux pour lesquels la personne a donné son accord exprès. La date est enregistrée à chaque changement.">
          <div className="flex flex-wrap gap-6 text-[13px]">
            {[["consentWhatsapp", "WhatsApp", c.consentWhatsapp], ["consentEmail", "Email", c.consentEmail], ["consentSms", "SMS", c.consentSms]].map(([k, l, d]) => (
              <label key={k as string} className="flex items-center gap-2"><input type="checkbox" name={k as string} defaultChecked={d as boolean} className="size-4 accent-[#2f6f5a]" /> {l as string}</label>
            ))}
          </div>
        </Section>
      </ActionForm>

      <Section title="Projet immobilier — le besoin" help="Ce que le client demande, confronté à ce que notre stock peut lui proposer. Une fiche peut porter plusieurs projets.">
        {[...projs, null].map((p) => {
          const pv = computeVerdicts(p ?? undefined, lots, residences);
          if (!p && !newProject) return <Link key="new" href="?tab=info&edit=1&newproject=1" className="btn-secondary mt-2">+ Nouveau projet</Link>;
          return (
            <div key={p?.id ?? "new"} className="mb-5 rounded-xl border border-line bg-white p-4">
              <div className="mb-3 flex items-center justify-between"><b className="text-[13px]">{p ? `Projet #${p.id}` : "Nouveau projet"}</b>{p && <ProjectButtons contactId={c.id} projectId={p.id} primary={p.isPrimary} />}</div>
              {p && (
                <table className="mb-4 w-full text-[13px]"><thead><tr><th className="th">Critère</th><th className="th">Ce que le client demande</th><th className="th">Notre stock y répond</th></tr></thead>
                  <tbody>
                    <tr><td className="td">Résidence</td><td className="td">{resName(p.residenceId)}</td><td className="td"><VerdictBadge v={pv.residence} /></td></tr>
                    <tr><td className="td">Typologie</td><td className="td">{p.typology || "—"}</td><td className="td"><VerdictBadge v={pv.typologie} /> <span className="ml-1 text-xs text-muted">{pv.stockLine}</span></td></tr>
                    <tr><td className="td">Localisation</td><td className="td">{p.location || "—"}</td><td className="td"><VerdictBadge v={pv.localisation} /></td></tr>
                    <tr><td className="td">Budget</td><td className="td">{fmtDZD(p.budget)}</td><td className="td"><VerdictBadge v={pv.budget} />{pv.minPrice ? <span className="ml-1 text-xs text-muted">dès {fmtDZD(pv.minPrice)}</span> : null}</td></tr>
                  </tbody></table>
              )}
              <ActionForm action={saveProject.bind(null, c.id, p?.id ?? null)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" submit={p ? "Mettre à jour" : "Ajouter le projet"}>
                <div><label className="label">Résidence</label><select name="residenceId" defaultValue={p?.residenceId ?? ""} className="input"><option value="">—</option>{lookups.residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                <div><label className="label">Typologie</label><select name="typology" defaultValue={p?.typology ?? ""} className="input"><option value="">—</option>{lookups.refs.typologie.map((t) => <option key={t}>{t}</option>)}</select></div>
                <div><label className="label">Localisation (commune)</label><select name="location" defaultValue={p?.location ?? ""} className="input"><option value="">—</option>{lookups.refs.commune.map((t) => <option key={t}>{t}</option>)}</select></div>
                <div><label className="label">Budget (DZD)</label><input name="budget" defaultValue={p?.budget ?? ""} className="input" inputMode="numeric" /></div>
                <div className="col-span-full mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Critères — le type de bien commande les champs affichés</div>
                <CriteriaFields types={lookups.refs.type_bien} defaults={{ propertyType: p?.propertyType ?? "", surfaceMin: p?.surfaceMin ?? null, floor: p?.floor ?? "", bedrooms: p?.bedrooms ?? null, balcony: p?.balcony ?? false, otherCriteria: p?.otherCriteria ?? "" }} />
              </ActionForm>
            </div>
          );
        })}
      </Section>
    </div>
  );
}
