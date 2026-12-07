import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { lots, residences } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { LOT_STATUSES } from "@/lib/constants";
import { fmtDZD, fmtM } from "@/lib/format";
import { Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Disponibilités" };

export default async function StockPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser();
  const p = await searchParams;
  const resList = await db.select().from(residences).where(eq(residences.active, true)).orderBy(asc(residences.name));
  const current = resList.find((r) => r.id === Number(p.residence)) ?? resList[0];
  const all = current ? await db.select().from(lots).where(eq(lots.residenceId, current.id)).orderBy(asc(lots.numero)) : [];
  const shown = all.filter((l) => (!p.typology || l.typology === p.typology) && (!p.status || l.status === p.status));
  const typologies = [...new Set(all.map((l) => l.typology))];
  const buildings = [...new Set(shown.map((l) => l.building || "—"))].sort((a, b) => (a === "Parking") ? 1 : (b === "Parking") ? -1 : a.localeCompare(b));
  const qs = (x: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ residence: current?.id ? String(current.id) : undefined, typology: p.typology, status: p.status, ...x }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader eyebrow="Produit" title="Disponibilités" sub="Grille de vente en temps réel : chaque case est un lot, sa couleur son statut">
        {current && <a href={`/api/export?kind=stock&residence=${current.id}`} className="btn-secondary">Export Excel</a>}
      </PageHeader>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {resList.map((r) => <Link key={r.id} href={`?residence=${r.id}`} className={`tab ${current?.id === r.id ? "tab-active" : ""}`}>{r.name}</Link>)}
      </div>
      {!current ? <div className="card"><Empty>Aucune résidence active.</Empty></div> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {Object.entries(LOT_STATUSES).map(([k, v]) => {
              const n = all.filter((l) => l.status === k);
              return (
                <Link key={k} href={qs({ status: p.status === k ? undefined : k })} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] ${p.status === k ? "border-brand bg-white" : "border-line bg-card"}`}>
                  <span className="size-3 rounded" style={{ background: v.bg, border: `2px solid ${v.color}` }} /><b>{n.length}</b> {v.label}
                  <span className="text-xs text-muted">{fmtM(n.reduce((a, l) => a + l.price, 0))}</span>
                </Link>
              );
            })}
            <span className="mx-2 h-6 w-px bg-line" />
            <Link href={qs({ typology: undefined })} className={`rounded-full border px-3 py-1 text-xs font-semibold ${!p.typology ? "border-brand bg-brand text-white" : "border-line bg-white text-muted"}`}>Toutes typologies</Link>
            {typologies.map((t) => <Link key={t} href={qs({ typology: t })} className={`rounded-full border px-3 py-1 text-xs font-semibold ${p.typology === t ? "border-brand bg-brand text-white" : "border-line bg-white text-muted"}`}>{t}</Link>)}
          </div>
          {buildings.length === 0 && <div className="card"><Empty>Aucun lot pour ces filtres.</Empty></div>}
          <div className="space-y-5">
            {buildings.map((b) => {
              const inB = shown.filter((l) => (l.building || "—") === b);
              const floors = [...new Set(inB.map((l) => l.floor ?? 0))].sort((x, y) => y - x);
              return (
                <div key={b} className="card overflow-x-auto p-5">
                  <h3 className="mb-3 text-lg font-semibold">{b === "—" ? "Lots" : b === "Parking" ? "Parkings & boxes" : `Bloc ${b}`} <span className="text-sm font-normal text-muted">· {inB.length} lot(s)</span></h3>
                  <div className="space-y-2">
                    {floors.map((f) => (
                      <div key={f} className="flex items-stretch gap-2">
                        <div className="flex w-16 shrink-0 items-center justify-center rounded-lg bg-cream text-xs font-semibold text-muted">{f < 0 ? `S${-f}` : f === 0 ? "RDC" : f === 1 ? "1er" : `${f}e`}</div>
                        {inB.filter((l) => (l.floor ?? 0) === f).map((l) => {
                          const s = LOT_STATUSES[l.status];
                          return (
                            <Link key={l.id} href={`/stock/lot/${l.id}`} title={`${l.typology} · ${l.surface ?? "?"} m² · ${fmtDZD(l.price)} · ${s.label}`}
                              className="min-w-[112px] rounded-lg border-2 px-2.5 py-1.5 text-[12px] transition hover:-translate-y-0.5 hover:shadow-md" style={{ background: s.bg, borderColor: s.color }}>
                              <div className="flex items-center justify-between gap-2"><b className="font-mono">{l.numero}</b><span className="text-[10px] font-semibold" style={{ color: s.color }}>{s.label}</span></div>
                              <div className="text-[11px] text-ink/80">{l.typology} · {l.surface ? `${Number(l.surface)} m²` : "—"}</div>
                              <div className="text-[11px] font-semibold">{fmtM(l.price)}</div>
                            </Link>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
