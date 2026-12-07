import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { installments, lots, payments, reservations, residences, sales, scoreHistory, tickets, users, type Contact, type User } from "@/db/schema";
import { createTicket } from "@/app/actions/sav";
import { setCustomBonus } from "@/app/actions/fiche";
import { TICKET_PRIORITIES } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtDZD } from "@/lib/format";
import { can } from "@/lib/permissions";
import { allocate, saleTotals } from "@/lib/sales";
import { COMPONENTS } from "@/lib/scoring";
import { getSettings, type RulesSettings } from "@/lib/settings";
import { Empty, Pill, Progress, SaleStatusBadge, ScoreBadge, TicketPriorityBadge, TicketStatusBadge } from "@/components/ui";
import { ActionForm, LoanSimulator, RecomputeButton } from "@/components/fiche/client";
import { ReservationForm, type FreeLot } from "@/components/reservation-form";
import { ReservationRowActions } from "@/components/reservation-actions";

export async function TabVentes({ c, u }: { c: Contact; u: User }) {
  const [resvs, sls] = await Promise.all([
    db.select({ r: reservations, lot: lots, res: residences.name }).from(reservations).innerJoin(lots, eq(lots.id, reservations.lotId))
      .innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(reservations.contactId, c.id)).orderBy(desc(reservations.createdAt)),
    db.select({ s: sales, lot: lots, res: residences.name }).from(sales).innerJoin(lots, eq(lots.id, sales.lotId))
      .innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(sales.contactId, c.id)).orderBy(desc(sales.createdAt)),
  ]);
  const ids = sls.map((x) => x.s.id);
  const [inst, pays] = ids.length ? await Promise.all([
    db.select().from(installments).where(inArray(installments.saleId, ids)), db.select().from(payments).where(inArray(payments.saleId, ids)),
  ]) : [[], []];
  const RS = { active: ["Active", "#2F6F5A"], expiree: ["Expirée", "#B07A1F"], annulee: ["Annulée", "#8A8580"], convertie: ["Vente ouverte", "#7A4FA0"] } as const;
  return (
    <div className="space-y-4">
      <div className="card overflow-x-auto"><div className="flex items-center justify-between px-5 pt-5"><h3 className="text-lg font-semibold">Dossiers de vente</h3></div>
        {sls.length === 0 ? <Empty>Aucune vente pour ce contact.</Empty> : (
          <table className="mt-3 w-full text-[13px]"><thead><tr>{["Référence", "Lot", "Prix net", "Statut", "Encaissé", "En retard", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{sls.map(({ s, lot, res }) => {
              const t = saleTotals(allocate(inst.filter((i) => i.saleId === s.id), pays.filter((p) => p.saleId === s.id)), s.netPrice);
              return (
                <tr key={s.id}><td className="td ref">{s.ref}</td><td className="td">{res}-{lot.typology}-{lot.numero}</td><td className="td">{fmtDZD(s.netPrice)}</td>
                  <td className="td"><SaleStatusBadge s={s.status} /></td>
                  <td className="td w-44"><div className="text-xs">{fmtDZD(t.paid)} ({t.paidPct} %)</div><Progress value={t.paidPct} /></td>
                  <td className={`td ${t.overdue ? "font-semibold text-bad" : "text-muted"}`}>{t.overdue ? fmtDZD(t.overdue) : "—"}</td>
                  <td className="td"><Link href={`/ventes/${s.id}`} className="btn-secondary btn-sm">Ouvrir le dossier</Link></td></tr>
              );
            })}</tbody></table>
        )}
      </div>
      <div className="card overflow-x-auto"><div className="px-5 pt-5"><h3 className="text-lg font-semibold">Options & réservations</h3></div>
        {resvs.length === 0 ? <Empty>Aucune option ni réservation. Posez-en une depuis l'onglet « Score Commercial ».</Empty> : (
          <table className="mt-3 w-full text-[13px]"><thead><tr>{["Référence", "Lot", "Type", "Prix net", "Remise", "Expiration", "Statut", "Actions"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{resvs.map(({ r, lot, res }) => (
              <tr key={r.id}><td className="td ref">{r.ref}</td><td className="td">{res}-{lot.typology}-{lot.numero}</td><td className="td">{r.type === "option" ? "Option" : "Réservation"}</td>
                <td className="td">{fmtDZD(r.netPrice)}</td>
                <td className="td">{r.discount ? <>{fmtDZD(r.discount)} {r.discountStatus === "en_attente" && <Pill color="#B07A1F">à valider</Pill>}</> : "—"}</td>
                <td className="td">{r.expiresAt ? fmtDateTime(r.expiresAt) : "—"}</td>
                <td className="td"><Pill color={RS[r.status][1]} dot>{RS[r.status][0]}</Pill></td>
                <td className="td"><ReservationRowActions id={r.id} active={r.status === "active" && can(u, "reserve")} isOption={r.type === "option"}
                  canSell={r.status === "active" && can(u, "manageSales") && r.discountStatus !== "en_attente"} canExtend={can(u, "extendOption")} canApprove={can(u, "approveDiscount") && r.discountStatus === "en_attente"} /></td></tr>
            ))}</tbody></table>
        )}
      </div>
    </div>
  );
}

export async function TabFinancement({ c, price, rules }: { c: Contact; price: number; rules: RulesSettings }) {
  return <LoanSimulator id={c.id} price={price || c.budget || 0} income={c.monthlyIncome ?? 0} rate={rules.defaultRate} years={rules.defaultYears} debtRatio={rules.debtRatio} />;
}

export async function TabSav({ c, u, refs, team }: { c: Contact; u: User; refs: Record<string, string[]>; team: { id: number; name: string; role: string }[] }) {
  const [list, sls] = await Promise.all([
    db.select({ t: tickets, who: users.name }).from(tickets).leftJoin(users, eq(users.id, tickets.assignedToId)).where(eq(tickets.contactId, c.id)).orderBy(desc(tickets.createdAt)),
    db.select({ s: sales, lot: lots, res: residences.name }).from(sales).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(sales.contactId, c.id)),
  ]);
  return (
    <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
      {u.role !== "hotesse" && (
        <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Nouvelle demande SAV</h3>
          <ActionForm action={createTicket} className="grid gap-3" submit="Créer le ticket" resetOnOk>
            <input type="hidden" name="contactId" value={c.id} />
            <div><label className="label">Objet *</label><input name="title" className="input" required placeholder="Ex. infiltration salle de bain" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">Catégorie</label><select name="category" className="input">{refs.sav_categorie.map((x) => <option key={x}>{x}</option>)}</select></div>
              <div><label className="label">Priorité</label><select name="priority" defaultValue="normale" className="input">{TICKET_PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></div>
            </div>
            {sls.length > 0 && <div><label className="label">Bien concerné</label><select name="saleId" className="input"><option value="">—</option>{sls.map(({ s, lot, res }) => <option key={s.id} value={s.id}>{res}-{lot.typology}-{lot.numero} ({s.ref})</option>)}</select></div>}
            <div><label className="label">Assigner à</label><select name="assignedToId" className="input"><option value="">Équipe SAV (automatique)</option>{team.filter((t) => ["sav", "adv", "directeur"].includes(t.role)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
            <div><label className="label">Description</label><textarea name="description" rows={3} className="input" /></div>
          </ActionForm></div>
      )}
      <div className="card overflow-x-auto"><div className="px-5 pt-5"><h3 className="text-lg font-semibold">Historique SAV</h3></div>
        {list.length === 0 ? <Empty>Aucune demande SAV.</Empty> : (
          <table className="mt-3 w-full text-[13px]"><thead><tr>{["Réf.", "Objet", "Catégorie", "Priorité", "Statut", "Assigné", "Échéance"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{list.map(({ t, who }) => (
              <tr key={t.id}><td className="td"><Link href={`/sav/${t.id}`} className="ref hover:underline">{t.ref}</Link></td><td className="td"><Link href={`/sav/${t.id}`} className="font-semibold hover:text-brand">{t.title}</Link></td>
                <td className="td">{t.category}</td><td className="td"><TicketPriorityBadge p={t.priority} /></td><td className="td"><TicketStatusBadge s={t.status} /></td>
                <td className="td">{who ?? "—"}</td><td className={`td ${t.dueAt && t.dueAt < new Date() && !["resolu", "clos"].includes(t.status) ? "font-semibold text-bad" : ""}`}>{fmtDate(t.dueAt)}</td></tr>
            ))}</tbody></table>
        )}
      </div>
    </div>
  );
}

export async function TabScore({ c, u, residences: resList, freeLots, primaryResidenceId, optionDays }: {
  c: Contact; u: User; residences: { id: number; name: string }[]; freeLots: FreeLot[]; primaryResidenceId: number | null; optionDays: number;
}) {
  const [scores, { rules }] = await Promise.all([
    db.select().from(scoreHistory).where(eq(scoreHistory.contactId, c.id)).orderBy(desc(scoreHistory.createdAt)).limit(15), getSettings(),
  ]);
  const last = scores[0];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="card p-5 text-center">
          <div className="label">Score global</div>
          <div className="font-serif text-6xl font-semibold text-brand-dark">{c.score}<span className="text-2xl text-muted">/100</span></div>
          <div className="mt-2"><ScoreBadge score={c.score} level={c.scoreLevel} /></div>
          <div className="mt-2 text-xs text-muted">Priorité {c.priority} · calculé le {fmtDateTime(c.scoredAt)}</div>
          <div className="mt-4"><RecomputeButton id={c.id} /></div>
          <ActionForm action={setCustomBonus.bind(null, c.id)} className="mt-4 grid gap-2 text-left" submit="Appliquer">
            <label className="label">Bonus « sur mesure » (0 à 5)</label><input name="bonus" type="number" min={0} max={5} defaultValue={c.customBonus} className="input" />
          </ActionForm>
        </div>
        <div className="card p-5">
          <h3 className="mb-3 text-lg font-semibold">Composantes</h3>
          <div className="space-y-3">
            {COMPONENTS.map((k) => {
              const val = last?.breakdown?.[k.key] ?? 0;
              return <div key={k.key}><div className="flex justify-between text-[13px]"><span>{k.label}</span><b>{val} / {k.max}</b></div><Progress value={(val / k.max) * 100} className="mt-1" /></div>;
            })}
          </div>
          <h3 className="mb-2 mt-5 text-lg font-semibold">Règles appliquées</h3>
          <ul className="grid gap-1 text-[13px] sm:grid-cols-2">
            {last?.rules.map((r, i) => <li key={i} className="flex justify-between rounded border border-line bg-white px-2.5 py-1.5"><span>{r.label}</span><b className={r.points < 0 ? "text-bad" : "text-ok"}>{r.points > 0 ? "+" : ""}{r.points}</b></li>)}
          </ul>
        </div>
      </div>
      {can(u, "reserve") && (
        <div className="card p-5"><h3 className="mb-1 text-lg font-semibold">Planifier une option ou une réservation</h3>
          <p className="mb-4 text-xs text-muted">Seuls les lots libres sont proposés ; un lot ne peut porter qu'un engagement actif.</p>
          <ReservationForm fixedContactId={c.id} residences={resList} lots={freeLots} defaultResidenceId={primaryResidenceId} optionDays={optionDays} approvalPct={can(u, "approveDiscount") ? undefined : rules.discountApprovalPct} />
        </div>
      )}
      <div className="card overflow-x-auto"><div className="p-5 pb-0"><h3 className="text-lg font-semibold">Historique des calculs</h3></div>
        <table className="mt-3 w-full text-[13px]"><thead><tr><th className="th">Date</th><th className="th">Score</th><th className="th">Profil</th><th className="th">Intérêt</th><th className="th">Pénalité</th><th className="th">Qualification</th></tr></thead>
          <tbody>{scores.map((s) => (
            <tr key={s.id}><td className="td">{fmtDateTime(s.createdAt)}</td><td className="td font-semibold">{s.score} · {s.level}</td><td className="td">{s.breakdown.profil}</td><td className="td">{s.breakdown.interet}</td><td className="td text-bad">{s.penalty ? `−${s.penalty}` : "0"}</td><td className="td">{s.qualification}</td></tr>
          ))}</tbody></table>
      </div>
    </div>
  );
}
