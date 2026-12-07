import { parseId } from "@/lib/params";
import Link from "next/link";
import { and, eq, isNull, not, inArray } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, reservations, residences } from "@/db/schema";
import { createSale } from "@/app/actions/sales";
import { requirePerm } from "@/lib/auth";
import { FINANCINGS } from "@/lib/constants";
import { todayStr } from "@/lib/dates";
import { fmtDZD, fullName } from "@/lib/format";
import { getLookups } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { splitAmounts } from "@/lib/sales";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";

export const metadata = { title: "Nouvelle vente" };

export default async function NewSalePage({ searchParams }: { searchParams: Promise<{ reservation?: string }> }) {
  await requirePerm("manageSales");
  const reservation = parseId((await searchParams).reservation);
  const [{ plan, phases }, lookups] = await Promise.all([getSettings(), getLookups()]);
  const [r] = reservation ? await db.select({ r: reservations, c: contacts, lot: lots, res: residences.name }).from(reservations)
    .innerJoin(contacts, eq(contacts.id, reservations.contactId)).innerJoin(lots, eq(lots.id, reservations.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .where(eq(reservations.id, reservation)) : [];
  const [actives, free, buyers] = await Promise.all([
    db.select({ r: reservations, c: contacts, lot: lots, res: residences.name }).from(reservations)
      .innerJoin(contacts, eq(contacts.id, reservations.contactId)).innerJoin(lots, eq(lots.id, reservations.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
      .where(and(eq(reservations.status, "active"), not(eq(reservations.discountStatus, "en_attente")))),
    db.select({ l: lots, res: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.status, "libre")),
    db.select().from(contacts).where(and(isNull(contacts.archivedAt), not(inArray(contacts.stage, ["perdu"])))).orderBy(contacts.lastName).limit(3000),
  ]);
  const net = r ? r.r.netPrice : 0;
  const amounts = net ? splitAmounts(net, plan.map((p) => p.pct)) : [];
  const phaseLabel = (k: string) => phases.find((p) => p.key === k)?.label ?? k;

  return (
    <>
      <Link href="/ventes" className="text-sm text-muted hover:text-ink">← Ventes</Link>
      <PageHeader eyebrow="Ventes & Contrats" title="Ouvrir un dossier de vente" sub="Le lot passe en « vendu », le contact devient client et l'échéancier VSP est généré automatiquement." />
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <div className="card p-5">
          <ActionForm action={createSale} className="grid gap-4 sm:grid-cols-2" submit="Créer le dossier de vente">
            {r ? (
              <div className="rounded-xl border border-brand/30 bg-brand/5 p-4 sm:col-span-2">
                <input type="hidden" name="reservationId" value={r.r.id} />
                <div className="eyebrow">Depuis la réservation {r.r.ref}</div>
                <div className="mt-1 text-[15px] font-semibold">{fullName(r.c)} — {r.res}-{r.lot.typology}-{r.lot.numero}</div>
                <div className="text-[13px] text-muted">Prix catalogue {fmtDZD(r.r.catalogPrice)} · remise {fmtDZD(r.r.discount)} · <b className="text-ink">prix net {fmtDZD(r.r.netPrice)}</b></div>
              </div>
            ) : (
              <>
                <div className="sm:col-span-2"><label className="label">Depuis une réservation active</label>
                  <select name="reservationId" className="input" defaultValue=""><option value="">— Vente directe (choisir client et lot ci-dessous) —</option>
                    {actives.map(({ r: x, c, lot, res }) => <option key={x.id} value={x.id}>{x.ref} · {fullName(c)} · {res}-{lot.typology}-{lot.numero} · {fmtDZD(x.netPrice)}</option>)}
                  </select></div>
                <div><label className="label">Client (vente directe)</label><select name="contactId" className="input"><option value="">—</option>{buyers.map((c) => <option key={c.id} value={c.id}>{fullName(c)} — {c.clientRef ?? c.ref}</option>)}</select></div>
                <div><label className="label">Lot libre (vente directe)</label><select name="lotId" className="input"><option value="">—</option>{free.map(({ l, res }) => <option key={l.id} value={l.id}>{res}-{l.typology}-{l.numero} — {fmtDZD(l.price)}</option>)}</select></div>
                <div><label className="label">Remise (vente directe, DZD)</label><input name="discount" className="input" placeholder="0" /></div>
              </>
            )}
            <div><label className="label">Date de signature du contrat</label><input type="date" name="contractDate" defaultValue={todayStr()} className="input" /></div>
            <div><label className="label">Notaire</label><input name="notary" className="input" placeholder="Maître …" /></div>
            <div><label className="label">Mode de financement</label><select name="financing" defaultValue={r?.c.financing === "inconnu" ? "autofinancement" : r?.c.financing} className="input">{FINANCINGS.filter((f) => f.key !== "inconnu").map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></div>
            <div><label className="label">Banque</label><select name="bankName" className="input"><option value="">—</option>{lookups.refs.banque.map((b) => <option key={b}>{b}</option>)}</select></div>
            <div><label className="label">Montant du crédit (DZD)</label><input name="loanAmount" className="input" /></div>
            <div><label className="label">Apporteur d'affaires</label><select name="partnerId" defaultValue={r?.c.partnerId ?? ""} className="input"><option value="">—</option>{lookups.partners.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.commissionPct} %)</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label">Notes</label><textarea name="notes" rows={2} className="input" /></div>
          </ActionForm>
        </div>
        <div className="card p-5">
          <h3 className="text-lg font-semibold">Échéancier qui sera généré</h3>
          <p className="mb-3 text-xs text-muted">Échéancier type (Paramètres). Les tranches dont la phase de chantier est déjà atteinte deviennent exigibles immédiatement.</p>
          <table className="w-full text-[13px]"><thead><tr><th className="th">Tranche</th><th className="th">%</th>{net > 0 && <th className="th">Montant</th>}</tr></thead>
            <tbody>{plan.map((p, i) => (
              <tr key={p.key}><td className="td">{p.label}<div className="text-[11px] text-muted">{phaseLabel(p.phaseKey)}</div></td><td className="td">{p.pct} %</td>{net > 0 && <td className="td whitespace-nowrap">{fmtDZD(amounts[i])}</td>}</tr>
            ))}</tbody></table>
        </div>
      </div>
    </>
  );
}
