"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Modal } from "./modal";

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="btn-secondary" disabled={pending} onClick={() => start(() => router.refresh())}>{pending ? "Actualisation…" : "↻ Rafraîchir les métriques"}</button>;
}

type Series = { k: string; n: number }[];
export function AffluenceButton({ data }: { data: Record<"jour" | "semaine" | "mois" | "annee" | "hotesse" | "center", Series> }) {
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState<"jour" | "semaine" | "mois" | "annee">("jour");
  const series = data[period];
  const max = Math.max(1, ...series.map((s) => s.n));
  const total = (s: Series) => s.reduce((a, x) => a + x.n, 0);
  return (
    <>
      <button className="btn-secondary" onClick={() => setOpen(true)}>Affluence</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Clients reçus" wide>
        <div className="mb-4 inline-flex rounded-lg border border-line bg-white p-0.5">
          {([["jour", "Par jour"], ["semaine", "Par semaine"], ["mois", "Par mois"], ["annee", "Par année"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setPeriod(k)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${period === k ? "bg-brand text-white" : "text-muted"}`}>{l}</button>
          ))}
        </div>
        <div className="flex h-44 items-end gap-1.5">
          {series.map((s) => (
            <div key={s.k} className="flex flex-1 flex-col items-center gap-1 min-w-0">
              <span className="text-[10px] font-semibold">{s.n || ""}</span>
              <div className="w-full rounded-t bg-brand" style={{ height: `${(s.n / max) * 130}px`, minHeight: 2 }} />
              <span className="text-[9px] text-muted truncate w-full text-center">{s.k}</span>
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {([["Par hôtesse", data.hotesse], ["Par sales center", data.center]] as const).map(([t, s]) => (
            <div key={t}><h4 className="font-semibold mb-2">{t}</h4>
              {s.map((x) => <div key={x.k} className="flex justify-between border-b border-line/60 py-1.5 text-[13px]"><span>{x.k}</span><b>{x.n} <span className="text-muted font-normal">({total(s) ? Math.round((x.n / total(s)) * 100) : 0} %)</span></b></div>)}
              {s.length === 0 && <p className="text-sm text-muted">Aucune donnée</p>}
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

type Item = { id: number; cid: number; name: string; label: string; at: string };
export function ActionTabs({ tabs, initial }: { tabs: { key: string; label: string; items: Item[]; action?: boolean }[]; initial?: string }) {
  const [active, setActive] = useState(tabs.some((t) => t.key === initial) ? initial! : tabs[0].key);
  const tab = tabs.find((t) => t.key === active)!;
  return (
    <div className="card">
      <div className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setActive(t.key)} className={`tab flex items-center gap-2 py-3 ${active === t.key ? "tab-active" : ""}`}>
            {t.label}<span className={`rounded-full px-2 py-0.5 text-[11px] ${t.items.length ? "bg-brand text-white" : "bg-line text-muted"}`}>{t.items.length}</span>
          </button>
        ))}
      </div>
      <div className="divide-y divide-line/60">
        {tab.items.length === 0 && <p className="p-6 text-center text-sm text-muted">Rien à traiter 🎉</p>}
        {tab.items.map((i) => (
          <Link key={`${tab.key}-${i.id}`} href={`/fiche/${i.cid}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-cream/60">
            <span><b className="text-[13px]">{i.name}</b> <span className="text-[13px] text-muted">— {i.label}</span></span>
            <span className="flex items-center gap-3 text-xs text-muted">{new Date(i.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
              {tab.action && <span className="badge bg-warn/15 text-warn">Action requise</span>}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
