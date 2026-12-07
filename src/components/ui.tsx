import Link from "next/link";
import { LOT_STATUSES, saleStatusOf, stageOf, TICKET_PRIORITIES, TICKET_STATUSES } from "@/lib/constants";
import { initial } from "@/lib/format";
import { INSTALLMENT_STATES } from "@/lib/sales";
import { verdictTone } from "@/lib/stock";
import { ArcDecor, ArcMark } from "./brand";

export function Pill({ color, children, dot = false }: { color: string; children: React.ReactNode; dot?: boolean }) {
  return <span className="badge" style={{ background: color + "1A", color }}>{dot && <span className="size-1.5 rounded-full" style={{ background: color }} />}{children}</span>;
}
export function StageBadge({ stage }: { stage: string }) {
  const s = stageOf(stage);
  return <Pill color={s.color} dot>{s.label}</Pill>;
}
export function PriorityBadge({ p }: { p: string }) {
  return <Pill color={p === "Haute" ? "#B2453A" : p === "Moyen" ? "#B07A1F" : "#8A8580"}>{p}</Pill>;
}
export function ScoreBadge({ score, level }: { score: number; level: string }) {
  const c = level === "HOT" ? "#B2453A" : level === "WARM" ? "#B07A1F" : "#3B6FB6";
  return <span className="badge font-mono" style={{ background: c + "1A", color: c }}>{score} PTS – {level}</span>;
}
export function VerdictBadge({ v }: { v: string }) {
  const t = verdictTone(v);
  return <Pill color={t === "ok" ? "#2F6F5A" : t === "warn" ? "#B07A1F" : t === "bad" ? "#B2453A" : "#8A8580"}>{v}</Pill>;
}
export function LotStatusBadge({ s }: { s: string }) {
  const x = LOT_STATUSES[s as keyof typeof LOT_STATUSES] ?? LOT_STATUSES.libre;
  return <Pill color={x.color} dot>{x.label}</Pill>;
}
export function SaleStatusBadge({ s }: { s: string }) {
  const x = saleStatusOf(s);
  return <Pill color={x.color} dot>{x.label}</Pill>;
}
export function InstallmentBadge({ s }: { s: keyof typeof INSTALLMENT_STATES }) {
  const x = INSTALLMENT_STATES[s];
  return <Pill color={x.color}>{x.label}</Pill>;
}
export function TicketStatusBadge({ s }: { s: string }) {
  const x = TICKET_STATUSES.find((t) => t.key === s) ?? TICKET_STATUSES[0];
  return <Pill color={x.color} dot>{x.label}</Pill>;
}
export function TicketPriorityBadge({ p }: { p: string }) {
  const x = TICKET_PRIORITIES.find((t) => t.key === p) ?? TICKET_PRIORITIES[1];
  return <Pill color={x.color}>{x.label}</Pill>;
}
export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand/10 font-semibold text-brand ring-1 ring-brand/15" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {initial(name)}
    </span>
  );
}
export function PageHeader({ title, sub, eyebrow, children }: { title: string; sub?: string; eyebrow?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-1 flex items-center gap-2"><ArcMark className="w-6" /><span className="eyebrow">{eyebrow}</span></div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
export function Kpi({ label, value, delta, hint, tone }: { label: string; value: React.ReactNode; delta?: number | null; hint?: React.ReactNode; tone?: "ok" | "warn" | "bad" }) {
  const accent = tone === "bad" ? "#B2453A" : tone === "warn" ? "#B07A1F" : "#367a63";
  return (
    <div className="card relative overflow-hidden p-4">
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: accent }} />
      <ArcDecor tone="brand" lines={3} className="absolute -right-16 -top-10 w-48 opacity-60" />
      <div className="label relative">{label}</div>
      <div className="relative mt-1 font-serif text-[24px] font-semibold leading-tight text-brand-dark">{value}</div>
      {delta != null && <div className={`relative mt-1 text-xs font-semibold ${delta >= 0 ? "text-ok" : "text-bad"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)} % vs mois dernier</div>}
      {hint && <div className="relative mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}
export function Card({ title, action, children, className = "", pad = true }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${pad ? "p-5" : ""} ${className}`}>
      {(title || action) && <div className={`mb-3 flex flex-wrap items-center justify-between gap-2 ${pad ? "" : "px-5 pt-5"}`}>{title && <h3 className="text-lg font-semibold">{title}</h3>}{action}</div>}
      {children}
    </section>
  );
}
export function Progress({ value, className = "" }: { value: number; className?: string }) {
  return <div className={`bar ${className}`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden py-10 text-center text-sm text-muted">
      <img src="/brand/emblem.png" alt="" className="mx-auto mb-2 h-8 w-auto opacity-20 grayscale" />
      {children}
    </div>
  );
}
export function Tabs({ tabs, active, base = "" }: { tabs: { key: string; label: string; count?: number }[]; active: string; base?: string }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <Link key={t.key} href={`${base}?tab=${t.key}`} className={`tab ${active === t.key ? "tab-active" : ""}`}>
          {t.label}{t.count != null && <span className={`ml-1.5 rounded-full px-1.5 py-px text-[10px] ${t.count ? "bg-brand text-white" : "bg-line text-muted"}`}>{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
export function SortLink({ col, label, params, base }: { col: string; label: string; params: Record<string, string | undefined>; base: string }) {
  const active = (params.sort ?? "date") === col;
  const dir = active && params.dir !== "asc" ? "asc" : "desc";
  const qs = new URLSearchParams(Object.entries({ ...params, sort: col, dir, page: undefined }).filter(([, v]) => v) as [string, string][]);
  return <Link href={`${base}?${qs}`} className={`hover:text-ink ${active ? "text-ink" : ""}`}>{label}{active ? (params.dir === "asc" ? " ↑" : " ↓") : ""}</Link>;
}
/** Barres horizontales simples (rapports) */
export function HBars({ rows, format = (n: number) => String(n), color = "#367a63" }: { rows: { label: string; value: number; sub?: string }[]; format?: (n: number) => string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="flex justify-between gap-3 text-[13px]"><span className="truncate">{r.label}</span><b className="whitespace-nowrap">{format(r.value)}{r.sub && <span className="ml-1 font-normal text-muted">{r.sub}</span>}</b></div>
          <div className="mt-1 h-1.5 rounded-full bg-line/60"><div className="h-1.5 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} /></div>
        </div>
      ))}
    </div>
  );
}
/** Histogramme vertical (séries mensuelles) */
export function VBars({ data, height = 160, format = (n: number) => String(n), highlightLast = true }: { data: { label: string; value: number }[]; height?: number; format?: (n: number) => string; highlightLast?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2" style={{ height: height + 40 }}>
      {data.map((d, i) => (
        <div key={d.label + i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[11px] font-semibold">{d.value ? format(d.value) : ""}</span>
          <div className="w-full rounded-t-md" style={{ height: `${(d.value / max) * height}px`, minHeight: 3, background: highlightLast && i === data.length - 1 ? "linear-gradient(180deg,#367a63,#0d3a35)" : "#cfc6b2" }} />
          <span className="w-full truncate text-center text-[10px] capitalize text-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
