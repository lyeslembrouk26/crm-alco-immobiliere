export function Block({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-semibold">{title}</h3>{action}</div>
      <dl className="space-y-2.5 text-[13px]">{children}</dl>
    </div>
  );
}
export function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line/50 pb-2 last:border-0">
      <dt className="text-muted">{k}</dt><dd className="text-right font-medium">{children || "—"}</dd>
    </div>
  );
}
export function Section({ title, help, children }: { title: string; help: string; children: React.ReactNode }) {
  return <div className="card p-5"><h3 className="text-lg font-semibold">{title}</h3><p className="mb-4 text-xs text-muted">{help}</p>{children}</div>;
}
