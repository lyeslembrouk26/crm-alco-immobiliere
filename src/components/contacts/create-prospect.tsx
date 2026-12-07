"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useFormAction } from "@/components/use-form-action";
import { createProspect, type CreateState } from "@/app/actions/contacts";
import { CIVILITIES } from "@/lib/constants";
import { Modal } from "@/components/modal";

type Lookups = {
  refs: Record<string, string[]>;
  residences: { id: number; name: string }[];
  commercials: { id: number; name: string }[];
  campaigns: { id: number; name: string; channel: string; status: string }[];
  partners: { id: number; name: string }[];
  stock: { residenceId: number; typology: string; propertyType: string; status: string }[];
};

export function CreateProspectButton({ lookups, isCommercial, autoOpen = false }: { lookups: Lookups; isCommercial: boolean; autoOpen?: boolean }) {
  const [open, setOpen] = useState(autoOpen);
  const [state, onSubmit, pending] = useFormAction<CreateState>(createProspect, null);
  const [residenceId, setResidenceId] = useState("");
  const [typology, setTypology] = useState("");
  const [source, setSource] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (state?.ok && state.id) { setOpen(false); router.push(`/fiche/${state.id}`); }
  }, [state, router]);

  const stockInfo = useMemo(() => {
    if (!typology) return null;
    const scope = lookups.stock.filter((l) => l.typology === typology && (!residenceId || l.residenceId === Number(residenceId)));
    return `${scope.filter((l) => l.status === "libre").length} disponible(s) sur ${scope.length}`;
  }, [typology, residenceId, lookups.stock]);
  const activeCampaigns = lookups.campaigns.filter((c) => c.status !== "terminee" && (!source || !c.channel || c.channel === source));

  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>+ Créer prospect</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Création de Fiche Prospect" wide>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid grid-cols-[90px_1fr] gap-2">
            <div><label className="label">Civilité</label><select name="civility" className="input"><option value="">—</option>{CIVILITIES.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className="label">Nom *</label><input name="lastName" required className="input" /></div>
          </div>
          <div><label className="label">Prénom</label><input name="firstName" className="input" /></div>
          <div><label className="label">Téléphone *</label><input name="phone" required className="input" placeholder="05 / 06 / 07…" /></div>
          <div><label className="label">Email</label><input name="email" type="email" className="input" /></div>
          <div><label className="label">Résidence souhaitée *</label>
            <select name="residenceId" required className="input" value={residenceId} onChange={(e) => setResidenceId(e.target.value)}>
              <option value="">Choisir…</option>{lookups.residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select></div>
          <div><label className="label">Budget (DZD)</label><input name="budget" inputMode="numeric" className="input" placeholder="ex. 25 000 000" /></div>
          <div><label className="label">Type de bien désiré</label>
            <select name="propertyType" className="input"><option value="">—</option>{lookups.refs.type_bien.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label">Typologie</label>
            <select name="typology" className="input" value={typology} onChange={(e) => setTypology(e.target.value)}>
              <option value="">—</option>{lookups.refs.typologie.map((t) => <option key={t}>{t}</option>)}
            </select>
            {stockInfo && <p className="mt-1 text-xs font-semibold text-brand">Stock en direct : {stockInfo}</p>}</div>
          <div><label className="label">Source d'acquisition</label>
            <select name="source" className="input" value={source} onChange={(e) => setSource(e.target.value)}><option value="">—</option>{lookups.refs.source.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="label">Campagne</label>
            <select name="campaignId" className="input"><option value="">—</option>{activeCampaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label">Apporteur d'affaires</label>
            <select name="partnerId" className="input"><option value="">—</option>{lookups.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          {!isCommercial && (
            <div><label className="label">Attribuer à un commercial</label>
              <select name="commercialId" className="input"><option value="">Affectation automatique</option>{lookups.commercials.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          )}
          <div className="sm:col-span-2 lg:col-span-3"><label className="label">Note</label><input name="note" className="input" placeholder="Contexte, demande particulière…" /></div>
          <fieldset className="sm:col-span-2 lg:col-span-3 rounded-lg border border-line bg-white px-3 py-2">
            <legend className="label !mb-0 px-1">Consentement exprès à être recontacté (loi 18-07) — à cocher uniquement si le prospect l'accepte</legend>
            <div className="flex flex-wrap gap-5 text-[13px]">
              {[["consentWhatsapp", "WhatsApp"], ["consentEmail", "Email"], ["consentSms", "SMS"]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" name={k} className="accent-[#2f6f5a]" /> {l}</label>
              ))}
            </div>
          </fieldset>
          {state?.error && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-lg bg-bad/10 p-3 text-sm text-bad">
              {state.error}
              {state.duplicate && <> — <Link className="font-semibold underline" href={`/fiche/${state.duplicate.id}`}>{state.duplicate.name} ({state.duplicate.ref})</Link></>}
            </div>
          )}
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Annuler</button>
            <button className="btn-primary" disabled={pending}>{pending ? "Création…" : "Créer la fiche"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
