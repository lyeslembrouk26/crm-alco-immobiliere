import { parseId } from "@/lib/params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { contacts, installments, lots, partners, payments, residences, sales, tickets, users } from "@/db/schema";
import { deliverSale, recordPayment, updateInstallment, updateSale } from "@/app/actions/sales";
import { requirePerm } from "@/lib/auth";
import { FINANCINGS, PAYMENT_METHODS, SALE_STATUSES, paymentMethodLabel } from "@/lib/constants";
import { todayStr } from "@/lib/dates";
import { fmtDate, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { allocate, saleTotals } from "@/lib/sales";
import { getLookups } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { Card, Empty, InstallmentBadge, Kpi, PageHeader, Progress, SaleStatusBadge, TicketStatusBadge } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { CallButton, CancelPaymentButton, CancelSaleButton } from "@/components/sales-client";

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("viewSales");
  const id = parseId((await params).id);
  if (!id) notFound();
  const [row] = await db.select({ s: sales, c: contacts, lot: lots, res: residences, com: users.name }).from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .leftJoin(users, eq(users.id, sales.commercialId)).where(eq(sales.id, id));
  if (!row) notFound();
  const { s, c, lot, res } = row;
  if (u.role === "commercial" && s.commercialId !== u.id) return <div className="card p-10 text-center">Ce dossier est suivi par un autre commercial.</div>;
  const [inst, pays, tks, [partner], lookups, { phases }] = await Promise.all([
    db.select().from(installments).where(eq(installments.saleId, id)).orderBy(asc(installments.position)),
    db.select({ p: payments, by: users.name }).from(payments).leftJoin(users, eq(users.id, payments.createdById)).where(eq(payments.saleId, id)).orderBy(desc(payments.paidAt), desc(payments.id)),
    db.select().from(tickets).where(eq(tickets.saleId, id)).orderBy(desc(tickets.createdAt)),
    s.partnerId ? db.select().from(partners).where(eq(partners.id, s.partnerId)) : Promise.resolve([]),
    getLookups(), getSettings(),
  ]);
  const states = allocate(inst, pays.map((x) => x.p));
  const t = saleTotals(states, s.netPrice);
  const instTotal = inst.reduce((a, i) => a + i.amount, 0);
  const manage = can(u, "manageSales") && s.status !== "desiste";
  const lotRef = `${res.name}-${lot.typology}-${lot.numero}`;
  const steps = ["en_cours", "signe", "acte", "livre"];
  const curStep = steps.indexOf(s.status);

  return (
    <>
      <Link href="/ventes" className="text-sm text-muted hover:text-ink">← Ventes</Link>
      <PageHeader eyebrow={`Dossier de vente ${s.ref}`} title={fullName(c)} sub={`${lotRef} · ${lot.surface ? Number(lot.surface) : "—"} m² · étage ${lot.floor ?? "—"} · commercial ${row.com ?? "—"}`}>
        <SaleStatusBadge s={s.status} />
        <Link href={`/fiche/${c.id}?tab=ventes`} className="btn-secondary">Fiche client</Link>
        <a href={`/print/echeancier/${s.id}`} target="_blank" className="btn-secondary">Échéancier PDF</a>
        <a href={`/print/pv-livraison/${s.id}`} target="_blank" className="btn-secondary">PV de livraison</a>
        {manage && <CancelSaleButton id={s.id} />}
      </PageHeader>
      {s.status === "desiste" && <div className="mb-4 rounded-lg bg-bad/10 px-4 py-3 text-sm text-bad">Désistement le {fmtDate(s.cancelledAt)} — {s.cancelReason || "sans motif"}. {t.paid ? `${fmtDZD(t.paid)} encaissés à rembourser.` : ""}</div>}

      {s.status !== "desiste" && (
        <div className="card mb-5 flex flex-wrap items-center gap-2 p-4">
          {steps.map((k, i) => (
            <div key={k} className="flex items-center gap-2">
              <span className={`flex size-7 items-center justify-center rounded-full text-xs font-bold ${i <= curStep ? "bg-brand text-white" : "bg-line text-muted"}`}>{i + 1}</span>
              <span className={`text-[13px] ${i <= curStep ? "font-semibold" : "text-muted"}`}>{SALE_STATUSES.find((x) => x.key === k)?.label}</span>
              {i < steps.length - 1 && <span className={`mx-1 h-px w-10 ${i < curStep ? "bg-brand" : "bg-line"}`} />}
            </div>
          ))}
        </div>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Prix net" value={fmtDZD(s.netPrice)} hint={s.discount ? `catalogue ${fmtDZD(s.catalogPrice)} − remise ${fmtDZD(s.discount)}` : "sans remise"} />
        <Kpi label="Encaissé" value={fmtDZD(t.paid)} hint={<Progress value={t.paidPct} className="mt-1" />} />
        <Kpi label="Reste à payer" value={fmtDZD(t.remaining)} />
        <Kpi label="Exigible (appelé)" value={fmtDZD(t.due)} tone={t.due ? "warn" : undefined} />
        <Kpi label="En retard" value={fmtDZD(t.overdue)} tone={t.overdue ? "bad" : undefined} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Échéancier" action={instTotal !== s.netPrice ? <span className="text-xs font-semibold text-warn">Total des tranches {fmtDZD(instTotal)} ≠ prix net</span> : undefined} pad={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-[13px]">
                <thead><tr>{["#", "Tranche", "Montant", "Échéance", "Payé", "Reste", "Statut", ""].map((h) => <th key={h} className="th !px-2.5">{h}</th>)}</tr></thead>
                <tbody>{states.map((i) => (
                  <tr key={i.id}>
                    <td className="td text-muted">{i.position}</td>
                    <td className="td">{i.label}<div className="text-[11px] text-muted">{Number(i.pct)} %{((pl) => (pl && pl !== i.label ? ` · ${pl}` : ""))(phases.find((p) => p.key === i.phaseKey)?.label)}{i.calledAt ? ` · appelée le ${fmtDate(i.calledAt)}` : ""}</div></td>
                    <td className="td whitespace-nowrap">{fmtDZD(i.amount)}</td><td className="td">{fmtDate(i.dueDate)}</td>
                    <td className="td whitespace-nowrap">{i.paid ? fmtDZD(i.paid) : "—"}</td><td className="td whitespace-nowrap">{i.remaining ? fmtDZD(i.remaining) : "—"}</td>
                    <td className="td"><InstallmentBadge s={i.state} /></td>
                    <td className="td">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {i.remaining > 0 && (i.calledAt || i.dueDate) && <a href={`/print/appel-fonds/${i.id}`} target="_blank" className="btn-secondary btn-sm">Lettre</a>}
                        {manage && i.remaining > 0 && !i.calledAt && <CallButton id={i.id} />}
                        {manage && (
                          <details className="relative">
                            <summary className="btn-ghost btn-sm cursor-pointer list-none">Modifier</summary>
                            <div className="absolute right-0 z-20 mt-1 w-80 rounded-xl border border-line bg-white p-3 shadow-xl">
                              <ActionForm action={updateInstallment.bind(null, i.id)} className="grid gap-2" submit="Enregistrer">
                                <input name="label" defaultValue={i.label} className="input" />
                                <input name="amount" defaultValue={i.amount} className="input" />
                                <input type="date" name="dueDate" defaultValue={i.dueDate ?? ""} className="input" />
                              </ActionForm>
                            </div>
                          </details>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>

          <Card title="Encaissements" pad={false}>
            {pays.length === 0 ? <Empty>Aucun encaissement.</Empty> : (
              <div className="overflow-x-auto"><table className="w-full text-[13px]">
                <thead><tr>{["Réf.", "Date", "Montant", "Mode", "Référence / banque", "Saisi par", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{pays.map(({ p, by }) => (
                  <tr key={p.id} className={p.cancelledAt ? "opacity-50 line-through" : ""}>
                    <td className="td ref">{p.ref}</td><td className="td">{fmtDate(p.paidAt)}</td><td className="td whitespace-nowrap font-semibold">{fmtDZD(p.amount)}</td>
                    <td className="td">{paymentMethodLabel(p.method)}</td><td className="td">{[p.reference, p.bank].filter(Boolean).join(" · ") || "—"}</td><td className="td">{by ?? "—"}</td>
                    <td className="td no-underline">{p.cancelledAt ? <span className="text-xs text-bad">annulé : {p.cancelReason}</span> : (
                      <span className="flex gap-3"><a href={`/print/recu/${p.id}`} target="_blank" className="text-xs font-semibold text-brand">Reçu</a>{can(u, "cancelPayments") && <CancelPaymentButton id={p.id} />}</span>
                    )}</td>
                  </tr>
                ))}</tbody></table></div>
            )}
          </Card>

          {tks.length > 0 && (
            <Card title="SAV lié" pad={false}>
              <table className="w-full text-[13px]"><tbody>{tks.map((x) => (
                <tr key={x.id}><td className="td"><Link href={`/sav/${x.id}`} className="ref">{x.ref}</Link></td><td className="td">{x.title}</td><td className="td">{x.category}</td><td className="td"><TicketStatusBadge s={x.status} /></td></tr>
              ))}</tbody></table>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {can(u, "recordPayments") && s.status !== "desiste" && t.remaining > 0 && (
            <Card title="Enregistrer un encaissement">
              <ActionForm action={recordPayment.bind(null, s.id)} className="grid grid-cols-2 gap-3" submit="Encaisser" resetOnOk>
                <div className="col-span-2"><label className="label">Montant (DZD)</label><input name="amount" className="input" defaultValue={t.due || t.overdue || ""} required /></div>
                <div><label className="label">Date</label><input type="date" name="paidAt" defaultValue={todayStr()} className="input" required /></div>
                <div><label className="label">Mode</label><select name="method" className="input">{PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></div>
                <div><label className="label">N° chèque / virement</label><input name="reference" className="input" /></div>
                <div><label className="label">Banque</label><select name="bank" className="input"><option value="">—</option>{lookups.refs.banque.map((b) => <option key={b}>{b}</option>)}</select></div>
                <div className="col-span-2"><label className="label">Note</label><input name="notes" className="input" /></div>
              </ActionForm>
              <p className="mt-2 text-[11px] text-muted">Le montant est imputé automatiquement sur les tranches les plus anciennes. Un reçu numéroté est généré.</p>
            </Card>
          )}
          <Card title="Dossier & contrat">
            {manage ? (
              <ActionForm action={updateSale.bind(null, s.id)} className="grid grid-cols-2 gap-3">
                <div className="col-span-2"><label className="label">Statut</label><select name="status" defaultValue={s.status} className="input">{SALE_STATUSES.filter((x) => x.key !== "desiste").map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></div>
                <div><label className="label">Signature contrat</label><input type="date" name="contractDate" defaultValue={s.contractDate ?? ""} className="input" /></div>
                <div><label className="label">Acte notarié</label><input type="date" name="deedDate" defaultValue={s.deedDate ?? ""} className="input" /></div>
                <div className="col-span-2"><label className="label">Notaire</label><input name="notary" defaultValue={s.notary} className="input" /></div>
                <div><label className="label">Financement</label><select name="financing" defaultValue={s.financing} className="input">{FINANCINGS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></div>
                <div><label className="label">Banque</label><select name="bankName" defaultValue={s.bankName} className="input"><option value="">—</option>{lookups.refs.banque.map((b) => <option key={b}>{b}</option>)}</select></div>
                <div><label className="label">Crédit (DZD)</label><input name="loanAmount" defaultValue={s.loanAmount ?? ""} className="input" /></div>
                <div><label className="label">Commission %</label><input name="commissionPct" defaultValue={s.commissionPct} className="input" /></div>
                {partner && <div className="col-span-2"><label className="label">Commission apporteur ({partner.name}) %</label><input name="partnerCommissionPct" defaultValue={s.partnerCommissionPct} className="input" /></div>}
                <div className="col-span-2"><label className="label">Notes</label><textarea name="notes" defaultValue={s.notes} rows={2} className="input" /></div>
              </ActionForm>
            ) : (
              <dl className="space-y-1.5 text-[13px]">
                {[["Signature", fmtDate(s.contractDate)], ["Acte notarié", fmtDate(s.deedDate)], ["Notaire", s.notary || "—"], ["Financement", FINANCINGS.find((f) => f.key === s.financing)?.label ?? s.financing], ["Banque", s.bankName || "—"]].map(([k, v]) => (
                  <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
                ))}
              </dl>
            )}
            <div className="mt-3 rounded-lg bg-cream p-3 text-xs text-muted">
              Commission commerciale : <b className="text-ink">{fmtDZD(Math.round((s.netPrice * Number(s.commissionPct)) / 100))}</b> ({Number(s.commissionPct)} %)
              {partner && <> · Apporteur {partner.name} : <b className="text-ink">{fmtDZD(Math.round((s.netPrice * Number(s.partnerCommissionPct)) / 100))}</b></>}
            </div>
          </Card>
          {manage && (
            <Card title="Livraison & remise des clés">
              {s.deliveredAt ? <p className="mb-3 text-[13px]">Clés remises le <b>{fmtDate(s.deliveredAt)}</b>.</p> : null}
              <ActionForm action={deliverSale.bind(null, s.id)} className="grid gap-3" submit={s.deliveredAt ? "Ajouter des réserves" : "Enregistrer la livraison"}>
                <div><label className="label">Date de remise des clés</label><input type="date" name="deliveredAt" defaultValue={s.deliveredAt ?? todayStr()} className="input" /></div>
                <div><label className="label">Réserves (une par ligne → ticket SAV)</label><textarea name="reserves" rows={3} className="input" placeholder={"Fissure plinthe séjour\nRéglage porte-fenêtre chambre 2"} /></div>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
