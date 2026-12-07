import { getBrand } from "@/lib/brand";
import { getSettings } from "@/lib/settings";
import { fmtDateLong } from "@/lib/format";
import { PrintButton } from "./print-button";

/** Gabarit A4 des documents (logo, références, mentions légales, filigrane) */
export async function PrintDoc({ title, subtitle, refNo, date, children, pages }: {
  title: string; subtitle?: string; refNo?: string; date?: Date | string | null; children?: React.ReactNode; pages?: React.ReactNode[];
}) {
  const [brand, { company: co }] = await Promise.all([getBrand(), getSettings()]);
  const legal = [co.legalName, co.address, co.phone && `Tél. ${co.phone}`, co.email, co.website].filter(Boolean).join(" · ");
  const ids = [co.rc && `RC ${co.rc}`, co.nif && `NIF ${co.nif}`, co.nis && `NIS ${co.nis}`, co.ai && `AI ${co.ai}`, co.agrement && `Agrément ${co.agrement}`].filter(Boolean).join(" · ");
  const Page = ({ children: c }: { children: React.ReactNode }) => (
    <article className="print-page relative mx-auto mb-8 min-h-[297mm] max-w-[210mm] overflow-hidden bg-white px-[14mm] pt-[12mm] pb-[26mm] text-[12.5px] leading-relaxed text-[#1f2a27] shadow-sm print:mb-0 print:min-h-0 print:p-0 print:shadow-none">
      <img src={brand.emblem} alt="" className="pointer-events-none absolute left-1/2 top-1/2 w-[55%] -translate-x-1/2 -translate-y-1/2 opacity-[0.035]" />
      <header className="relative flex items-start justify-between gap-6 border-b-2 border-[#0d3a35] pb-4">
        <img src={brand.logo} alt={brand.name} className="h-14 w-auto max-w-[300px] object-contain" />
        <div className="text-right">
          <div className="font-serif text-[22px] font-semibold leading-tight text-[#0d3a35]">{title}</div>
          {subtitle && <div className="text-[11px] text-[#5b6763]">{subtitle}</div>}
          {refNo && <div className="mt-1 font-mono text-[11px] text-[#2f6f5a]">{refNo}</div>}
          <div className="text-[11px] text-[#5b6763]">{co.address ? co.address.split(",").pop()?.trim() + ", le " : "Le "}{fmtDateLong(date ?? new Date())}</div>
        </div>
      </header>
      <svg viewBox="0 0 600 14" className="mb-5 mt-1 w-full" aria-hidden><path d="M0 12 C 160 0, 440 0, 600 12" stroke="#367a63" strokeWidth="1.5" fill="none" /></svg>
      <div className="relative">{c}</div>
      <footer className="absolute inset-x-[14mm] bottom-[8mm] border-t border-[#d9d3c6] pt-2 text-center text-[9.5px] leading-snug text-[#6b7571] print:static print:mt-4 print:break-inside-avoid">
        <div>{legal}</div>{ids && <div>{ids}</div>}
      </footer>
    </article>
  );
  return (
    <div className="min-h-screen bg-[#e9e5dc] py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between">
        <span className="text-sm text-muted">Aperçu avant impression — utilisez « Enregistrer au format PDF » pour un fichier.</span>
        <PrintButton />
      </div>
      {(pages ?? [children]).map((p, i) => <Page key={i}>{p}</Page>)}
    </div>
  );
}

export function DocTable({ rows, cols = 1 }: { rows: [string, React.ReactNode][]; cols?: 1 | 2 }) {
  if (cols === 2) {
    const half = Math.ceil(rows.length / 2);
    return <div className="grid grid-cols-2 gap-x-8"><DocTable rows={rows.slice(0, half)} /><DocTable rows={rows.slice(half)} /></div>;
  }
  return (
    <table className="w-full border-collapse text-[12px]">
      <tbody>{rows.map(([k, v]) => (
        <tr key={k} className="border-b border-[#e4dfd4]"><td className="w-[42%] py-1.5 pr-3 text-[#5b6763] print:py-1">{k}</td><td className="py-1.5 font-semibold print:py-1">{v || "—"}</td></tr>
      ))}</tbody>
    </table>
  );
}
export function DocSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mb-5 break-inside-avoid print:mb-3"><h2 className="mb-2 border-l-[3px] border-[#367a63] pl-2 font-serif text-[16px] font-semibold text-[#0d3a35]">{title}</h2>{children}</section>;
}
export function Signatures({ left, right }: { left: string; right: string }) {
  return (
    <div className="mt-14 grid break-inside-avoid grid-cols-2 gap-12 text-center text-[11px] text-[#5b6763] print:mt-6">
      {left ? <div><div className="h-20 print:h-14" /><div className="border-t border-[#9aa49f] pt-1.5">{left}</div></div> : <div />}
      <div><div className="h-20 print:h-14" /><div className="border-t border-[#9aa49f] pt-1.5">{right}</div></div>
    </div>
  );
}
