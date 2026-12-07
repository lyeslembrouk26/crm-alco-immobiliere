import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { paymentMethodLabel } from "@/lib/constants";
import { amountInWords, fmtDate, fmtDZD, politeName } from "@/lib/format";
import { loadSaleDoc } from "@/lib/print-data";
import { allocate } from "@/lib/sales";
import { getSettings } from "@/lib/settings";
import { DocSection, DocTable, PrintDoc, Signatures } from "@/components/print-doc";

export default async function PrintReceipt({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("viewFinance");
  const [p] = await db.select({ p: payments, by: users.name }).from(payments).leftJoin(users, eq(users.id, payments.createdById)).where(eq(payments.id, parseId((await params).id) ?? 0));
  if (!p) notFound();
  const d = await loadSaleDoc(p.p.saleId);
  if (!d) notFound();
  const { company } = await getSettings();
  // Imputation : état des tranches avant / après ce paiement (ordre chronologique)
  const before = d.pays.filter((x) => !x.cancelledAt && (x.paidAt < p.p.paidAt || (x.paidAt === p.p.paidAt && x.id < p.p.id)));
  const s0 = allocate(d.inst, before), s1 = allocate(d.inst, [...before, p.p]);
  const covered = s1.map((x, i) => ({ label: x.label, delta: x.paid - s0[i].paid })).filter((x) => x.delta > 0).map((x) => `${x.label} (${fmtDZD(x.delta)})`);
  return (
    <PrintDoc title="Reçu d'encaissement" subtitle={d.res.name} refNo={p.p.ref} date={p.p.paidAt}>
      {p.p.cancelledAt && <div className="mb-4 rounded border-2 border-[#b2453a] p-2 text-center font-bold text-[#b2453a]">REÇU ANNULÉ — {p.p.cancelReason}</div>}
      <p className="mb-4 text-[12.5px]">{company.legalName || company.name} reconnaît avoir reçu de <b>{politeName(d.c)}</b> la somme de :</p>
      <div className="mb-5 rounded-lg border border-[#cfc8b9] bg-[#f7f4ee] p-4 text-center">
        <div className="font-serif text-[26px] font-semibold text-[#0d3a35]">{fmtDZD(p.p.amount)}</div>
        <div className="text-[12px] italic">{amountInWords(p.p.amount)} dinars algériens</div>
      </div>
      <DocSection title="Détail">
        <DocTable rows={[["Date de règlement", fmtDate(p.p.paidAt)], ["Mode", paymentMethodLabel(p.p.method)], ["Référence", p.p.reference], ["Banque", p.p.bank], ["Dossier de vente", `${d.s.ref} — ${d.lotRef}`], ["Imputé sur", covered.join(" · ") || "—"]]} />
      </DocSection>
      <DocSection title="Situation du compte après ce règlement">
        <DocTable rows={[["Prix net", fmtDZD(d.s.netPrice)], ["Total encaissé", fmtDZD(s1.reduce((a, x) => a + x.paid, 0))], ["Reste à payer", fmtDZD(d.s.netPrice - s1.reduce((a, x) => a + x.paid, 0))]]} />
      </DocSection>
      <p className="text-[11px] text-[#5b6763]">Encaissement saisi par {p.by ?? "—"}. {p.p.method === "cheque" ? "Reçu délivré sous réserve d'encaissement effectif du chèque." : ""}</p>
      <Signatures left="L'acquéreur" right={`Pour ${company.name} — cachet et signature`} />
    </PrintDoc>
  );
}
