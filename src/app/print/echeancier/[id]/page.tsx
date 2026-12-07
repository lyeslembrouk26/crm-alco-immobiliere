import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { fmtDate, fmtDZD, politeName } from "@/lib/format";
import { loadSaleDoc } from "@/lib/print-data";
import { INSTALLMENT_STATES } from "@/lib/sales";
import { getSettings } from "@/lib/settings";
import { DocSection, DocTable, PrintDoc } from "@/components/print-doc";

export default async function PrintSchedule({ params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("viewSales");
  const id = parseId((await params).id);
  if (!id) notFound();
  const d = await loadSaleDoc(id);
  if (!d || (u.role === "commercial" && d.s.commercialId !== u.id)) notFound();
  const { company } = await getSettings();
  return (
    <PrintDoc title="Échéancier de paiement" subtitle={d.res.name} refNo={d.s.ref} date={new Date()}>
      <DocSection title="Acquéreur et bien">
        <DocTable rows={[["Acquéreur", politeName(d.c)], ["Dossier", d.c.clientRef ?? d.c.ref], ["Lot", d.lotRef], ["Contrat signé le", fmtDate(d.s.contractDate)], ["Prix net", fmtDZD(d.s.netPrice)]]} />
      </DocSection>
      <DocSection title="Tranches">
        <table className="w-full text-[12px]"><thead><tr className="border-b border-[#cfc8b9] text-left text-[#5b6763]"><th className="py-1">#</th><th>Tranche</th><th className="text-right">Montant</th><th className="pl-3">Échéance</th><th className="text-right">Payé</th><th className="text-right">Reste</th><th className="pl-3">Statut</th></tr></thead>
          <tbody>{d.states.map((i) => (
            <tr key={i.id} className="border-b border-[#ece7dc]"><td className="py-1">{i.position}</td><td>{i.label}</td><td className="text-right">{fmtDZD(i.amount)}</td><td className="pl-3">{fmtDate(i.dueDate)}</td>
              <td className="text-right">{fmtDZD(i.paid)}</td><td className="text-right font-semibold">{fmtDZD(i.remaining)}</td><td className="pl-3">{INSTALLMENT_STATES[i.state].label}</td></tr>
          ))}</tbody>
          <tfoot><tr className="font-semibold"><td colSpan={2} className="py-1.5">Total</td><td className="text-right">{fmtDZD(d.s.netPrice)}</td><td /><td className="text-right">{fmtDZD(d.totals.paid)}</td><td className="text-right">{fmtDZD(d.totals.remaining)}</td><td /></tr></tfoot>
        </table>
      </DocSection>
      {company.rib && <p className="text-[12px]">Règlements par virement au compte {company.bank} — RIB <b>{company.rib}</b>, en rappelant la référence <b>{d.s.ref}</b>.</p>}
    </PrintDoc>
  );
}
