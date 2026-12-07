import { asc } from "drizzle-orm";
import { db } from "@/db";
import { referentials, salesCenters } from "@/db/schema";
import { addReferential, saveCompany, saveLoginPage, savePhases, savePlan, saveRules, saveSalesCenter, uploadBranding } from "@/app/actions/settings";
import { requirePerm } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { REFERENTIAL_KINDS } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { Card, PageHeader, Tabs } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { RefControls } from "@/components/settings-client";

export const metadata = { title: "Paramètres" };

export default async function ParametresPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requirePerm("admin");
  const { tab = "societe" } = await searchParams;
  const [refs, centers, s, brand] = await Promise.all([
    db.select().from(referentials).orderBy(asc(referentials.kind), asc(referentials.sortOrder)),
    db.select().from(salesCenters).orderBy(asc(salesCenters.name)), getSettings(), getBrand(),
  ]);
  const co = s.company, r = s.rules;
  const planRows = [...s.plan, ...Array.from({ length: Math.max(0, 8 - s.plan.length) }, () => ({ key: "", label: "", pct: 0, phaseKey: "" }))];
  const phaseRows = [...s.phases, ...Array.from({ length: 3 }, () => ({ key: "", label: "" }))];
  const F = ({ k, label, wide }: { k: keyof typeof co; label: string; wide?: boolean }) => (
    <div className={wide ? "sm:col-span-2" : ""}><label className="label">{label}</label><input name={k} defaultValue={co[k]} className="input" dir={k === "nameAr" ? "rtl" : undefined} /></div>
  );
  const N = ({ k, label, hint }: { k: keyof typeof r; label: string; hint?: string }) => (
    <div><label className="label">{label}</label><input name={k} defaultValue={String(r[k])} className="input" />{hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}</div>
  );

  return (
    <>
      <PageHeader eyebrow="Administration" title="Paramètres" sub="Identité du promoteur, règles commerciales, échéancier VSP, phases de chantier et référentiels" />
      <Tabs active={tab} tabs={[
        { key: "societe", label: "Société & identité" }, { key: "regles", label: "Règles commerciales" }, { key: "echeancier", label: "Échéancier & phases" },
        { key: "referentiels", label: "Référentiels" }, { key: "centers", label: "Sales centers" }, { key: "integrations", label: "Site web & automatisations" },
      ]} />

      {tab === "societe" && (
        <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
          <Card title="Informations légales (en-têtes et pieds des documents)">
            <ActionForm action={saveCompany} className="grid gap-3 sm:grid-cols-2">
              <F k="name" label="Nom commercial" /><F k="nameAr" label="Nom en arabe" />
              <F k="legalName" label="Raison sociale" /><F k="tagline" label="Activité" />
              <F k="address" label="Adresse du siège" wide />
              <F k="phone" label="Téléphone" /><F k="email" label="Email" /><F k="website" label="Site web" /><F k="agrement" label="N° d'agrément promoteur" />
              <F k="rc" label="RC" /><F k="nif" label="NIF" /><F k="nis" label="NIS" /><F k="ai" label="Article d'imposition" />
              <F k="bank" label="Banque (paiements)" /><F k="rib" label="RIB" />
            </ActionForm>
          </Card>
          <div className="space-y-4">
          <Card title="Logos">
            <div className="mb-4 grid gap-3">
              <div className="rounded-lg border border-line bg-white p-4"><img src={brand.logo} alt="" className="h-12 w-auto" /></div>
              <div className="rounded-lg p-4" style={{ background: "#0d3a35" }}><img src={brand.logoDark} alt="" className="h-12 w-auto" /></div>
            </div>
            <ActionForm action={uploadBranding} className="grid gap-3" submit="Téléverser">
              <div><label className="label">Logo couleur (fond clair)</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="input" /></div>
              <div><label className="label">Logo pour fond sombre (menu)</label><input type="file" name="logoDark" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="input" /></div>
            </ActionForm>
            <ActionForm action={uploadBranding} className="mt-2" submit="Rétablir les logos par défaut" danger><input type="hidden" name="resetLogos" value="1" /></ActionForm>
            <p className="mt-2 text-[11px] text-muted">PNG transparent recommandé. Les logos apparaissent dans le menu, la page de connexion et tous les documents imprimés.</p>
          </Card>
          <Card title="Page de connexion">
            <div className="relative mb-4 aspect-[16/9] overflow-hidden rounded-lg" style={{ background: "linear-gradient(180deg,#233e67,#43597b 70%,#0b111c)" }}>
              {brand.loginImage && <img src={brand.loginImage} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_35%]" />}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-8 text-[11px] font-semibold uppercase tracking-[0.25em] text-white/90">
                {brand.loginCaption || "Sans légende"} · {brand.wordmark}
              </div>
            </div>
            <ActionForm action={saveLoginPage} className="grid gap-3" submit="Enregistrer">
              <div><label className="label">Visuel (photo ou perspective d&apos;une résidence, format carré conseillé, 5 Mo max)</label><input type="file" name="loginImage" accept="image/jpeg,image/png,image/webp" className="input" /></div>
              <div><label className="label">Légende (ex. Résidence Océane)</label><input name="loginCaption" defaultValue={brand.loginCaption} maxLength={60} className="input" /></div>
              <div><label className="label">Grande signature en bas de page</label><input name="loginWordmark" defaultValue={brand.wordmark} maxLength={24} className="input" /></div>
            </ActionForm>
            <ActionForm action={saveLoginPage} className="mt-2" submit="Rétablir la page par défaut" danger><input type="hidden" name="resetLogin" value="1" /></ActionForm>
            <p className="mt-2 text-[11px] text-muted">Un ciel de nuit dégagé autour du bâtiment donne le meilleur rendu : le visuel se fond dans l&apos;arrière-plan.</p>
          </Card>
          </div>
        </div>
      )}

      {tab === "regles" && (
        <Card title="Règles commerciales">
          <ActionForm action={saveRules} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <N k="optionDays" label="Durée d'une option (jours)" /><N k="optionReminderHours" label="Alerte avant expiration (h)" />
            <N k="discountApprovalPct" label="Remise max sans validation (%)" hint="Au-delà, la direction valide" /><N k="commissionPct" label="Commission commerciale (%)" hint="Modifiable par commercial" />
            <N k="slaFirstContactHours" label="Délai max de premier contact (h)" />
            <div><label className="label">Affectation automatique</label><select name="assignmentMode" defaultValue={r.assignmentMode} className="input"><option value="charge">Au moins chargé</option><option value="tour">Tour de rôle</option></select></div>
            <N k="proposalValidityDays" label="Validité d'une proposition (j)" /><N k="fundsCallDays" label="Délai de paiement d'un appel de fonds (j)" />
            <N k="debtRatio" label="Taux d'endettement max (%)" /><N k="defaultRate" label="Taux bancaire par défaut (%)" /><N k="defaultYears" label="Durée de crédit par défaut (ans)" />
          </ActionForm>
        </Card>
      )}

      {tab === "echeancier" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Échéancier type des ventes sur plan">
            <p className="mb-3 text-xs text-muted">Tranches appliquées à chaque nouvelle vente. Chaque tranche est rattachée à une phase de chantier : quand la phase est déclarée atteinte, l'appel de fonds part automatiquement. Le total doit faire 100 %. Ce modèle est indicatif : adaptez-le à vos contrats.</p>
            <ActionForm action={savePlan} className="grid gap-2">
              <div className="grid grid-cols-[1fr_80px_1fr] gap-2 text-[11px] font-semibold uppercase text-muted"><span>Tranche</span><span>%</span><span>Phase</span></div>
              {planRows.map((p, i) => (
                <div key={i} className="grid grid-cols-[1fr_80px_1fr] gap-2">
                  <input name="label" defaultValue={p.label} className="input" /><input name="pct" defaultValue={p.pct || ""} className="input" />
                  <select name="phaseKey" defaultValue={p.phaseKey} className="input"><option value="">—</option>{s.phases.map((ph) => <option key={ph.key} value={ph.key}>{ph.label}</option>)}</select>
                </div>
              ))}
            </ActionForm>
          </Card>
          <Card title="Phases de chantier">
            <p className="mb-3 text-xs text-muted">Étapes suivies dans chaque programme (onglet « Avancement »). Laissez un libellé vide pour supprimer une phase.</p>
            <ActionForm action={savePhases} className="grid gap-2">
              {phaseRows.map((p, i) => (<div key={i}><input type="hidden" name="key" value={p.key} /><input name="label" defaultValue={p.label} className="input" placeholder="Nouvelle phase" /></div>))}
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "referentiels" && (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {REFERENTIAL_KINDS.map((k) => (
            <Card key={k.key} title={k.label}>
              <ul className="mb-4 max-h-72 divide-y divide-line/60 overflow-y-auto">
                {refs.filter((x) => x.kind === k.key).map((x) => (
                  <li key={x.id} className={`flex items-center justify-between py-1.5 text-[13px] ${x.active ? "" : "opacity-50"}`}><span>{x.label}</span><RefControls id={x.id} active={x.active} /></li>
                ))}
              </ul>
              <ActionForm action={addReferential} className="flex gap-2" submit="Ajouter" resetOnOk>
                <input type="hidden" name="kind" value={k.key} /><input name="label" className="input" placeholder="Nouvelle valeur" required />
              </ActionForm>
            </Card>
          ))}
        </div>
      )}

      {tab === "centers" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...centers, null].map((c) => (
            <Card key={c?.id ?? "new"} title={c ? c.name : "Nouveau sales center"}>
              <ActionForm action={saveSalesCenter.bind(null, c?.id ?? null)} className="grid gap-3 sm:grid-cols-2" submit={c ? "Mettre à jour" : "Créer"} resetOnOk={!c}>
                <input name="name" defaultValue={c?.name} placeholder="Nom" className="input" required />
                <select name="active" defaultValue={c?.active === false ? "off" : "on"} className="input"><option value="on">Actif</option><option value="off">Inactif</option></select>
                <input name="address" defaultValue={c?.address} placeholder="Adresse (envoyée au client)" className="input col-span-full" />
                <input name="mapsUrl" defaultValue={c?.mapsUrl} placeholder="Lien Google Maps" className="input col-span-full" />
              </ActionForm>
            </Card>
          ))}
        </div>
      )}

      {tab === "integrations" && (
        <div className="space-y-4">
          <Card title="Formulaire du site web → CRM">
            <p className="mb-2 text-[13px]">Le formulaire de contact et l'assistant du site créent les leads automatiquement :</p>
            <pre className="overflow-x-auto rounded-lg bg-side p-4 text-[12px] text-[#E6EFEA]">{`POST /api/public/leads
x-api-key: <SITE_API_KEY du fichier .env>
Content-Type: application/json

{ "nom": "Benali", "prenom": "Karim", "telephone": "0550 00 00 00",
  "email": "karim@exemple.dz", "residence": "Océane", "typologie": "F4",
  "budget": 25000000, "message": "…", "origine": "Formulaire de contact",
  "utm_campaign": "aureane-fb", "consentement": true }`}</pre>
            <p className="mt-2 text-xs text-muted">Chaque lead est dédoublonné, scoré, étiqueté « MQL » ou « À développer », rattaché à sa campagne (utm_campaign), attribué automatiquement et notifié à l'équipe.</p>
          </Card>
          <Card title="Tâches automatiques">
            <p className="text-[13px]">Expiration des options, rappels avant expiration, alertes de premier contact, échéances en retard et tickets SAV hors délai sont traités à la navigation (toutes les 5 minutes au plus). Pour un traitement garanti, programmez un appel régulier :</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-side p-4 text-[12px] text-[#E6EFEA]">{`*/15 * * * *  curl -s "https://votre-crm/api/cron?key=CRON_SECRET"`}</pre>
          </Card>
          <Card title="Emails"><p className="text-[13px]">Renseignez SMTP_HOST, SMTP_USER, SMTP_PASS et SMTP_FROM dans le fichier .env pour envoyer le mail de bienvenue depuis la fiche. Les autres messages (modèles) s'ouvrent dans WhatsApp, la messagerie ou les SMS du poste.</p></Card>
        </div>
      )}
    </>
  );
}
