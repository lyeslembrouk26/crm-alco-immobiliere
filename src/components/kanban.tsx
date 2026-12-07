"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setStage } from "@/app/actions/contacts";
import { STAGES, type Stage } from "@/lib/constants";
import { fmtDZD, fmtM } from "@/lib/format";
import { PriorityBadge } from "./ui";

export type KanbanItem = { id: number; name: string; ref: string; stage: string; priority: string; phone: string; budget: number | null; commercial: string | null; rdv?: number };

export function Kanban({ items }: { items: KanbanItem[] }) {
  const [optimistic, move] = useOptimistic(items, (state, { id, stage }: { id: number; stage: string }) => state.map((i) => (i.id === id ? { ...i, stage } : i)));
  const [, start] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [error, setError] = useState("");

  const doMove = (id: number, stage: Stage) => start(async () => {
    move({ id, stage });
    try { setError(""); await setStage(id, stage); } catch (e) { setError((e as Error).message); }
  });

  return (
    <>
      {error && <p className="mb-2 text-sm text-bad">{error}</p>}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((s) => {
          const col = optimistic.filter((i) => i.stage === s.key);
          const vol = col.reduce((a, i) => a + (i.budget ?? 0), 0);
          const rdv = col.reduce((a, i) => a + (i.rdv ?? 0), 0);
          return (
            <div key={s.key}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData("text/plain")); if (id) doMove(id, s.key); }}
              className={`w-[270px] shrink-0 rounded-xl border p-2.5 transition ${over === s.key ? "border-brand bg-brand/5" : "border-line bg-[#EFEAE0]"}`}>
              <div className="mb-2.5 px-1">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold text-[13px]"><span className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>
                  <span className="text-xs text-muted">{s.proba} %</span>
                </div>
                <div className="mt-1 flex gap-3 text-[11px] text-muted"><span><b className="text-ink">{col.length}</b> fiches</span><span>{fmtM(vol)} DZD</span><span>{rdv} RDV</span></div>
              </div>
              <div className="space-y-2 min-h-[60px]">
                {col.map((i) => (
                  <div key={i.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i.id))}
                    className="relative cursor-grab rounded-lg border border-line bg-card p-3 shadow-sm active:cursor-grabbing">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/fiche/${i.id}`} className="font-semibold text-[13px] hover:text-brand leading-tight">{i.name}</Link>
                      <button onClick={() => setMenu(menu === i.id ? null : i.id)} className="text-muted hover:text-ink px-1" aria-label="Déplacer">⋯</button>
                    </div>
                    <div className="ref">{i.ref}</div>
                    <div className="mt-2 flex items-center justify-between text-[11px]"><PriorityBadge p={i.priority} /><span className="text-muted">{i.phone}</span></div>
                    <div className="mt-1.5 flex justify-between text-[11px] text-muted"><span>{fmtDZD(i.budget)}</span><span className="truncate max-w-[100px]">{i.commercial ?? "—"}</span></div>
                    {menu === i.id && (
                      <div className="absolute right-2 top-8 z-20 w-44 rounded-lg border border-line bg-white py-1 shadow-lg">
                        <div className="px-3 py-1 text-[10px] font-semibold uppercase text-muted">Déplacer vers…</div>
                        {STAGES.filter((x) => x.key !== i.stage).map((x) => (
                          <button key={x.key} onClick={() => { setMenu(null); doMove(i.id, x.key); }} className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-cream">{x.label}</button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
