"use client";
import { useState } from "react";
import { useFormAction } from "@/components/use-form-action";
import { bulkAction } from "@/app/actions/contacts";
import type { ActionState } from "@/app/actions/fiche";
import { STAGES } from "@/lib/constants";

/** Barre d'actions groupées : les cases à cocher de la liste portent form="bulk-form" */
export function BulkBar({ commercials, canAssign, archived }: { commercials: { id: number; name: string }[]; canAssign: boolean; archived: boolean }) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(bulkAction, null);
  const [action, setAction] = useState("");
  return (
    <form id="bulk-form" onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <select name="bulk" className="input !w-auto !py-1.5" value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">Action groupée…</option>
        {canAssign && <option value="assign">Réattribuer à…</option>}
        <option value="stage">Changer d'étape…</option>
        {archived ? <option value="unarchive">Restaurer</option> : <option value="archive">Archiver</option>}
      </select>
      {action === "assign" && <select name="value" className="input !w-auto !py-1.5"><option value="">Non attribué</option>{commercials.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
      {action === "stage" && <select name="value" className="input !w-auto !py-1.5">{STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>}
      <button className="btn-secondary !py-1.5" disabled={pending || !action}>{pending ? "…" : "Appliquer"}</button>
      {state?.error && <span className="text-xs text-bad">{state.error}</span>}
      {state?.ok && <span className="text-xs text-ok">✓ {state.ok}</span>}
    </form>
  );
}

export function SelectAll() {
  return (
    <input type="checkbox" aria-label="Tout sélectionner" className="size-4 accent-[#2f6f5a]"
      onChange={(e) => document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk-form"]').forEach((c) => (c.checked = e.target.checked))} />
  );
}
