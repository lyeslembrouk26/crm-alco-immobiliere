"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/modal";

type Result = { created: number; duplicates: number; errors: string[] };

export function ImportButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const router = useRouter();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr(""); setResult(null);
    const res = await fetch("/api/import", { method: "POST", body: new FormData(e.currentTarget) });
    const json = await res.json().catch(() => ({ error: "Réponse invalide" }));
    setBusy(false);
    if (!res.ok) setErr(json.error ?? "Import impossible");
    else { setResult(json); router.refresh(); }
  }

  return (
    <>
      <button className="btn-secondary" onClick={() => setOpen(true)}>Importer Excel</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Importer des prospects">
        <p className="text-sm text-muted mb-3">
          Fichier .xlsx, première ligne = en-têtes. Colonnes reconnues : <b>Nom</b>, Prénom, <b>Téléphone</b>, Email, Résidence, Budget, Typologie,
          Type de bien, Source, Commercial, Adresse, Réf historique, Type client, Situation, Revenu mensuel, Commune.
          Les doublons (même téléphone ou email) sont ignorés.
        </p>
        <a href="/api/export?kind=template" className="text-brand text-sm font-semibold">Télécharger le modèle</a>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <input type="file" name="file" accept=".xlsx" required className="input" />
          {err && <p className="text-sm text-bad">{err}</p>}
          {result && (
            <div className="rounded-lg bg-ok/10 p-3 text-sm">
              <b>{result.created}</b> fiche(s) créée(s), <b>{result.duplicates}</b> doublon(s) ignoré(s).
              {result.errors.length > 0 && <ul className="mt-2 list-disc pl-5 text-bad">{result.errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>}
            </div>
          )}
          <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy ? "Import en cours…" : "Importer"}</button></div>
        </form>
      </Modal>
    </>
  );
}
