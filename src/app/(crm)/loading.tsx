/** Affiché instantanément pendant le chargement d'un écran (réseau lent, gros volumes) */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Chargement…</span>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div className="space-y-3">
          <div className="h-2.5 w-28 rounded-full bg-[#d9d2c3]" />
          <div className="h-8 w-80 max-w-[70vw] rounded-lg bg-[#e3ddd0]" />
          <div className="h-3 w-56 rounded-full bg-[#e8e3d8]" />
        </div>
        <div className="hidden h-9 w-40 rounded-lg bg-[#e8e3d8] sm:block" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[108px] rounded-[12px] border border-line bg-card" />)}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="h-[340px] rounded-[12px] border border-line bg-card" />
        <div className="h-[340px] rounded-[12px] border border-line bg-card" />
      </div>
    </div>
  );
}
