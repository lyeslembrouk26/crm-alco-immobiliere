import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { lots, residences, users } from "@/db/schema";
import { loadContactFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { addDays, todayStr } from "@/lib/dates";
import { simulateLoan } from "@/lib/finance";
import { fmtDate, fmtDZD, politeName } from "@/lib/format";
import { splitAmounts } from "@/lib/sales";
import { getSettings } from "@/lib/settings";
import { DocSection, DocTable, PrintDoc } from "@/components/print-doc";

export default async function PrintProposal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const id = parseId((await params).id), lotId = parseId((await searchParams).lot);
  const c = id && lotId ? await loadContactFor(u, id).catch(() => null) : null;
  const sp = await searchParams;
  if (!c) notFound();
  const [row] = await db.select({ lot: lots, res: residences }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.id, lotId!));
  if (!row) notFound();
  const { lot, res } = row;
  const [com] = c.commercialId ? await db.select().from(users).where(eq(users.id, c.commercialId)) : [u];
  const { plan, rules, company } = await getSettings();
  const discount = Math.min(Number(sp.remise) || 0, lot.price - 1);
  const net = lot.price - discount;
  const amounts = splitAmounts(net, plan.map((p) => p.pct));
  const years = Number(sp.duree) || rules.defaultYears;
  const loan = Number(sp.taux) > 0 ? simulateLoan(net, Number(sp.apport) || 0, Number(sp.taux), years, rules.debtRatio) : null;
  return (
    <PrintDoc title="Proposition commerciale" subtitle={res.name} refNo={c.ref} date={new Date()}>
      <p className="mb-4 text-[12.5px]">{politeName(c)},<br />Suite à notre échange, nous avons le plaisir de vous proposer le bien suivant au sein de la <b>{res.name}</b>{res.commune ? `, à ${res.commune}` : ""}.</p>
      <DocSection title="Le bien">
        <DocTable cols={2} rows={[["Lot", `${lot.building ? `Bloc ${lot.building} · ` : ""}${lot.numero} — ${lot.propertyType} ${lot.typology}`], ["Surface", lot.surface ? `${Number(lot.surface)} m²` : "—"], ["Étage", lot.floor ?? "—"], ["Chambres", lot.bedrooms ?? "—"], ["Balcon / terrasse", lot.hasBalcony ? "Oui" : "Non"], ["Orientation", lot.orientation], ["Livraison prévue", fmtDate(res.deliveryDate)], ["Prix au m²", lot.surface ? fmtDZD(Math.round(net / Number(lot.surface))) : "—"]]} />
        {res.description && <p className="mt-2 text-[11.5px] text-[#5b6763]">{res.description}</p>}
      </DocSection>
      <DocSection title="Prix">
        <DocTable cols={discount ? 2 : 1} rows={[["Prix catalogue", fmtDZD(lot.price)], ...(discount ? [["Remise exceptionnelle", `− ${fmtDZD(discount)}`] as [string, string]] : []), ["Prix net proposé", <b key="p">{fmtDZD(net)}</b>]]} />
      </DocSection>
      <DocSection title="Échéancier de paiement (vente sur plans)">
        <table className="w-full text-[12px]"><thead><tr className="border-b border-[#cfc8b9] text-left text-[#5b6763]"><th className="py-1">Tranche</th><th>%</th><th className="text-right">Montant</th></tr></thead>
          <tbody>{plan.map((p, i) => <tr key={p.key} className="border-b border-[#ece7dc]"><td className="py-1">{p.label}</td><td>{p.pct} %</td><td className="text-right font-semibold">{fmtDZD(amounts[i])}</td></tr>)}</tbody></table>
        <p className="mt-1 text-[10.5px] text-[#6b7571]">Les tranches sont appelées au fur et à mesure de l'avancement constaté des travaux.</p>
      </DocSection>
      {loan && (
        <DocSection title="Simulation de financement (indicative)">
          <DocTable cols={2} rows={[["Apport personnel", `${fmtDZD(Number(sp.apport) || 0)} (${loan.downPct} %)`], ["Montant emprunté", fmtDZD(loan.principal)], ["Durée / taux", `${years} ans à ${Number(sp.taux)} %`], ["Mensualité estimée", <b key="m">{fmtDZD(loan.monthly)}</b>], ["Revenu mensuel conseillé", fmtDZD(loan.minIncome)], ["Coût du crédit", fmtDZD(loan.interest)]]} />
          <p className="mt-1 text-[10.5px] text-[#6b7571]">Simulation hors assurance et frais de dossier, sous réserve d'acceptation par l'établissement bancaire.</p>
        </DocSection>
      )}
      <p className="text-[12px]">Proposition valable jusqu'au <b>{fmtDate(addDays(todayStr(), rules.proposalValidityDays))}</b>, sous réserve de disponibilité du lot. Votre conseiller : <b>{com?.name}</b>{com?.phone ? ` — ${com.phone}` : company.phone ? ` — ${company.phone}` : ""}.</p>
    </PrintDoc>
  );
}
