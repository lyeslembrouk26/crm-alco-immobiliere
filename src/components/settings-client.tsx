"use client";
import { useTransition } from "react";
import { deleteReferential, toggleReferential } from "@/app/actions/settings";
import { deleteLot } from "@/app/actions/programmes";
import { deleteTemplate } from "@/app/actions/marketing";

export function RefControls({ id, active }: { id: number; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <span className="flex gap-3 text-xs">
      <button disabled={pending} className="text-brand font-semibold" onClick={() => start(() => toggleReferential(id, !active))}>{active ? "Désactiver" : "Activer"}</button>
      <button disabled={pending} className="text-bad" onClick={() => confirm("Supprimer cette valeur ?") && start(() => deleteReferential(id))}>Supprimer</button>
    </span>
  );
}
export function LotDelete({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return <button disabled={pending} className="text-xs text-bad" onClick={() => confirm("Supprimer ce lot ?") && start(async () => { try { await deleteLot(id); } catch (e) { alert((e as Error).message); } })}>Supprimer</button>;
}

export function DeleteTemplate({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} className="btn-danger" onClick={() => confirm("Supprimer ce modèle ?") && start(() => deleteTemplate(id))}>Supprimer</button>;
}
