"use client";
import { useTransition } from "react";
import { callInstallment, cancelPayment, cancelSale } from "@/app/actions/sales";

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>) => start(async () => { try { await fn(); } catch (e) { alert((e as Error).message); } });
  return { pending, run };
}
export function CallButton({ id }: { id: number }) {
  const { pending, run } = useRun();
  return <button disabled={pending} className="btn-secondary btn-sm" onClick={() => confirm("Émettre l'appel de fonds pour cette tranche ?") && run(() => callInstallment(id))}>Appeler</button>;
}
export function CancelPaymentButton({ id }: { id: number }) {
  const { pending, run } = useRun();
  return <button disabled={pending} className="text-xs text-bad hover:underline" onClick={() => { const r = prompt("Motif de l'annulation (chèque impayé, erreur de saisie…)"); if (r !== null) run(() => cancelPayment(id, r)); }}>Annuler</button>;
}
export function CancelSaleButton({ id }: { id: number }) {
  const { pending, run } = useRun();
  return <button disabled={pending} className="btn-danger" onClick={() => { const r = prompt("Motif du désistement : le lot redeviendra libre et les sommes encaissées seront signalées pour remboursement."); if (r !== null && confirm("Confirmer le désistement ?")) run(() => cancelSale(id, r)); }}>Désistement</button>;
}
