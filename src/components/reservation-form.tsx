"use client";
import { useMemo, useState } from "react";
import { useFormAction } from "@/components/use-form-action";
import { createReservation } from "@/app/actions/reservations";
import type { ActionState } from "@/app/actions/fiche";
import { fmtDZD } from "@/lib/format";

export type FreeLot = { id: number; residenceId: number; label: string; price: number; typology?: string };

export function ReservationForm({ contacts, residences, lots, fixedContactId, fixedLotId, defaultResidenceId, optionDays = 7, approvalPct }: {
  contacts?: { id: number; label: string }[]; residences: { id: number; name: string }[]; lots: FreeLot[];
  fixedContactId?: number; fixedLotId?: number; defaultResidenceId?: number | null; optionDays?: number; approvalPct?: number;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(createReservation, null);
  const fixed = fixedLotId ? lots.find((l) => l.id === fixedLotId) : undefined;
  const [res, setRes] = useState(fixed ? String(fixed.residenceId) : defaultResidenceId ? String(defaultResidenceId) : "");
  const [lotId, setLotId] = useState(fixed ? String(fixed.id) : "");
  const [discount, setDiscount] = useState("");
  const avail = useMemo(() => lots.filter((l) => !res || l.residenceId === Number(res)), [lots, res]);
  const lot = lots.find((l) => l.id === Number(lotId));
  const disc = Number(discount.replace(/\D/g, "")) || 0;
  const discPct = lot && disc ? (disc / lot.price) * 100 : 0;

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      {fixedContactId ? <input type="hidden" name="contactId" value={fixedContactId} /> : (
        <div className="sm:col-span-2"><label className="label">Prospect / dossier d'achat *</label>
          <select name="contactId" required className="input"><option value="">Choisir…</option>
            {contacts?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
      )}
      {fixed ? <><input type="hidden" name="lotId" value={fixed.id} /><div className="sm:col-span-2"><label className="label">Lot</label><input className="input bg-cream" readOnly value={fixed.label} /></div></> : <>
        <div><label className="label">Résidence *</label>
          <select className="input" required value={res} onChange={(e) => { setRes(e.target.value); setLotId(""); }}>
            <option value="">Choisir…</option>{residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select></div>
        <div><label className="label">Lot disponible *</label>
          <select name="lotId" required className="input" value={lotId} onChange={(e) => setLotId(e.target.value)}>
            <option value="">{avail.length ? "Choisir…" : "Aucun lot libre"}</option>
            {avail.map((l) => <option key={l.id} value={l.id}>{l.label} — {fmtDZD(l.price)}</option>)}
          </select></div>
      </>}
      <div><label className="label">Type *</label>
        <select name="type" className="input"><option value="option">Option bloquante ({optionDays} jours)</option><option value="reservation">Réservation contractuelle</option></select></div>
      <div><label className="label">Prix catalogue</label><input className="input bg-cream" readOnly value={lot ? fmtDZD(lot.price) : ""} placeholder="Automatique" /></div>
      <div><label className="label">Remise demandée (DZD)</label><input name="discount" inputMode="numeric" className="input" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
        {discPct > 0 && <p className={`mt-1 text-xs ${approvalPct != null && discPct > approvalPct ? "font-semibold text-warn" : "text-muted"}`}>{discPct.toFixed(1)} %{approvalPct != null && discPct > approvalPct ? ` — au-delà de ${approvalPct} %, validation de la direction requise` : ""}</p>}</div>
      <div><label className="label">Prix net facturé</label><input className="input bg-cream font-semibold" readOnly value={lot ? fmtDZD(Math.max(0, lot.price - disc)) : ""} placeholder="Calculé" /></div>
      <div className="sm:col-span-2"><label className="label">Note</label><input name="notes" className="input" placeholder="Conditions particulières…" /></div>
      <div className="flex items-center justify-end gap-3 sm:col-span-2">
        {state?.error && <span className="mr-auto text-sm text-bad">{state.error}</span>}
        {state?.ok && <span className="mr-auto text-sm text-ok">✓ {state.ok}</span>}
        <button className="btn-primary" disabled={pending}>{pending ? "Enregistrement…" : "Valider"}</button>
      </div>
    </form>
  );
}
