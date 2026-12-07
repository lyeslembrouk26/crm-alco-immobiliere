import { amountInWords, fmtDate, fmtDZD, politeName } from "@/lib/format";
import type { loadSaleDoc } from "@/lib/print-data";
import { getSettings } from "@/lib/settings";
import { DocTable, Signatures } from "./print-doc";

type Doc = NonNullable<Awaited<ReturnType<typeof loadSaleDoc>>>;

export async function FundsCallLetter({ d, installmentId }: { d: Doc; installmentId: number }) {
  const { company, phases } = await getSettings();
  const st = d.states.find((s) => s.id === installmentId)!;
  const phase = phases.find((p) => p.key === st.phaseKey)?.label ?? st.label;
  const overdue = d.states.filter((s) => s.state === "en_retard" && s.id !== st.id).reduce((a, s) => a + s.remaining, 0);
  return (
    <div className="text-[12.5px]">
      <div className="mb-5 ml-auto w-[55%] rounded border border-[#e4dfd4] p-3 text-[12px]"><b>{politeName(d.c)}</b><br />{d.c.address || "—"}<br />{d.c.phone}</div>
      <p className="mb-3"><b>Objet :</b> appel de fonds — {phase} — {d.res.name}, lot {d.lot.numero}</p>
      <p className="mb-3">{d.c.civility === "Mme" ? "Madame" : d.c.civility === "M." ? "Monsieur" : "Madame, Monsieur"},</p>
      {st.phaseKey === "signature"
        ? <p className="mb-3">Suite à la signature de votre contrat de vente sur plans ({d.s.ref}){d.s.contractDate ? ` le ${fmtDate(d.s.contractDate)}` : ""}, nous vous remercions de bien vouloir procéder au règlement de l'acompte prévu à l'échéancier :</p>
        : <p className="mb-3">Nous avons le plaisir de vous informer que l'étape « <b>{phase}</b> » de la {d.res.name} est atteinte. Conformément à l'échéancier de votre contrat ({d.s.ref}), nous vous remercions de bien vouloir procéder au règlement suivant :</p>}
      <div className="my-4 rounded-lg border border-[#cfc8b9] bg-[#f7f4ee] p-4 text-center">
        <div className="font-serif text-[24px] font-semibold text-[#0d3a35]">{fmtDZD(st.remaining)}</div>
        <div className="text-[11.5px] italic">{amountInWords(st.remaining)} dinars algériens</div>
        <div className="mt-1 text-[12px]">à régler au plus tard le <b>{fmtDate(st.dueDate)}</b></div>
      </div>
      <DocTable rows={[["Tranche", `${st.label} (${Number(st.pct)} % du prix)`], ["Montant de la tranche", fmtDZD(st.amount)], ["Déjà réglé sur cette tranche", fmtDZD(st.paid)],
        ["Total réglé à ce jour", fmtDZD(d.totals.paid)], ["Reste à payer sur le contrat", fmtDZD(d.totals.remaining)], ...(overdue ? [["Autres sommes échues non réglées", fmtDZD(overdue)] as [string, string]] : [])]} />
      {company.rib && <p className="mt-4">Règlement par virement : {company.bank} — RIB <b>{company.rib}</b>, en indiquant la référence <b>{d.s.ref}</b>.</p>}
      <p className="mt-3">Notre service administration des ventes reste à votre disposition{company.phone ? ` au ${company.phone}` : ""}. Nous vous prions d'agréer l'expression de nos salutations distinguées.</p>
      <Signatures left="" right={`Pour ${company.name}`} />
    </div>
  );
}
