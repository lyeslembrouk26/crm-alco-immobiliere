"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/components/icons";

/** Erreur inattendue sur un écran : on garde le menu, on propose de réessayer */
export default function CrmError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-[18px] border border-line bg-card p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-bad/10 text-bad"><Icon name="alert" className="size-6" /></span>
      <h1 className="mt-4 text-[28px] font-semibold">Cet écran n&apos;a pas pu s&apos;afficher</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        Vos données ne sont pas perdues. Réessayez ; si le problème persiste, transmettez la référence ci-dessous à l&apos;administrateur du CRM.
      </p>
      {error.digest && <p className="mt-3 font-mono text-[11px] text-muted">Référence : {error.digest}</p>}
      <div className="mt-6 flex justify-center gap-2">
        <button onClick={reset} className="btn-primary">Réessayer</button>
        <Link href="/" className="btn-secondary">Tableau de bord</Link>
      </div>
    </div>
  );
}
