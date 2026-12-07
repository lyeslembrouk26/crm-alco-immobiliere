import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { fmtDate, fmtDZD, politeName } from "@/lib/format";
import { loadSaleDoc } from "@/lib/print-data";
import { getSettings } from "@/lib/settings";
import { DocSection, DocTable, PrintDoc, Signatures } from "@/components/print-doc";

export default async function PrintDelivery({ params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("viewSales");
  const id = parseId((await params).id);
  const d = id ? await loadSaleDoc(id) : null;
  if (!d || (u.role === "commercial" && d.s.commercialId !== u.id)) notFound();
  const { company } = await getSettings();
  return (
    <PrintDoc title="Procès-verbal de livraison" subtitle="Remise des clés" refNo={d.s.ref} date={d.s.deliveredAt ?? new Date()}>
      <DocSection title="Parties et bien">
        <DocTable cols={2} rows={[["Acquéreur", politeName(d.c)], ["Pièce d'identité", d.c.idNumber], ["Programme", d.res.name], ["Lot", d.lotRef], ["Surface", d.lot.surface ? `${Number(d.lot.surface)} m²` : "—"], ["Date de livraison", fmtDate(d.s.deliveredAt)]]} />
      </DocSection>
      <DocSection title="Situation financière">
        <DocTable cols={2} rows={[["Prix net", fmtDZD(d.s.netPrice)], ["Total réglé", fmtDZD(d.totals.paid)], ["Solde restant", fmtDZD(d.totals.remaining)]]} />
      </DocSection>
      <DocSection title="Remise des clés et équipements">
        <table className="w-full text-[12px]"><tbody>{["Clés porte d'entrée", "Badges / télécommandes", "Clés boîte aux lettres", "Clés cave / parking", "Relevé compteur électricité", "Relevé compteur gaz", "Relevé compteur eau"].map((x) => (
          <tr key={x} className="border-b border-[#ece7dc]"><td className="w-1/2 py-1.5">{x}</td><td className="py-1.5 text-[#9aa49f]">Quantité / index : ________________</td></tr>
        ))}</tbody></table>
      </DocSection>
      <DocSection title="Réserves de l'acquéreur">
        <div className="space-y-2.5">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="border-b border-dotted border-[#9aa49f] pb-1 text-[#9aa49f]">{i + 1}.</div>)}</div>
        <p className="mt-2 text-[11px] text-[#5b6763]">Les réserves sont transmises au service après-vente de {company.name}, qui en assure le suivi jusqu'à leur levée.</p>
      </DocSection>
      <Signatures left="L'acquéreur (lu et approuvé)" right={`Pour ${company.name}`} />
    </PrintDoc>
  );
}
