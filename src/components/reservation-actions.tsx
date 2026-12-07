"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { cancelReservation, confirmOption, decideDiscount, extendOption } from "@/app/actions/reservations";
import { Modal } from "./modal";

export function ReservationRowActions({ id, active, isOption, canSell, canExtend = false, canApprove = false }: {
  id: number; active: boolean; isOption: boolean; canSell: boolean; canExtend?: boolean; canApprove?: boolean;
}) {
  const [pending, start] = useTransition();
  const run = (msg: string | null, fn: () => Promise<void>) => (msg === null || confirm(msg)) && start(async () => { try { await fn(); } catch (e) { alert((e as Error).message); } });
  return (
    <div className="flex flex-wrap gap-1.5">
      <a href={`/print/reservation/${id}`} target="_blank" className="btn-secondary btn-sm">Imprimer</a>
      {canApprove && <>
        <button disabled={pending} className="btn-primary btn-sm" onClick={() => run("Valider la remise ?", () => decideDiscount(id, true))}>Valider remise</button>
        <button disabled={pending} className="btn-danger btn-sm" onClick={() => run("Refuser la remise (prix catalogue rétabli) ?", () => decideDiscount(id, false))}>Refuser</button>
      </>}
      {active && isOption && <button disabled={pending} className="btn-secondary btn-sm" onClick={() => run("Confirmer l'option en réservation contractuelle ?", () => confirmOption(id))}>Confirmer</button>}
      {active && isOption && canExtend && <button disabled={pending} className="btn-secondary btn-sm" onClick={() => { const d = prompt("Prolonger l'option de combien de jours ?", "7"); if (d) run(null, () => extendOption(id, Number(d))); }}>Prolonger</button>}
      {canSell && <Link href={`/ventes/nouvelle?reservation=${id}`} className="btn-secondary btn-sm">Créer la vente</Link>}
      {active && <button disabled={pending} className="btn-danger btn-sm" onClick={() => run("Annuler et libérer le lot ?", () => cancelReservation(id))}>Annuler</button>}
    </div>
  );
}

export function ModalButton({ label, title, children, wide = false, className = "btn-primary" }: { label: string; title: string; children: React.ReactNode; wide?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} wide={wide}>{children}</Modal>
    </>
  );
}
