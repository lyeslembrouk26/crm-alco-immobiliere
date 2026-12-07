import { oneOf } from "@/lib/params";
import Link from "next/link";
import { and, count, desc, eq, inArray, isNull, not, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, reservations, residences, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { expireOptions } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { Empty, Kpi, PageHeader, Pill } from "@/components/ui";
import { ReservationForm } from "@/components/reservation-form";
import { ModalButton, ReservationRowActions } from "@/components/reservation-actions";

export const metadata = { title: "Réservations & Options" };
const RS = { active: ["Active", "#2F6F5A"], expiree: ["Expirée", "#B07A1F"], annulee: ["Annulée", "#8A8580"], convertie: ["Vente ouverte", "#7A4FA0"] } as const;

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const u = await requireUser();
  if (u.role === "hotesse") return <div className="card p-10 text-center">Accès réservé aux équipes commerciales.</div>;
  await expireOptions();
  const { tab = "active", q } = await searchParams;
  const { rules } = await getSettings();
  const mine = !can(u, "seeAllContacts") ? or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId)) : undefined;
  const w: (SQL | undefined)[] = [mine];
  if (tab === "remises") w.push(eq(reservations.status, "active"), eq(reservations.discountStatus, "en_attente"));
  else if (tab === "expire") w.push(eq(reservations.status, "active"), eq(reservations.type, "option"));
  else if (tab !== "all") w.push(eq(reservations.status, oneOf(tab, ["active", "expiree", "annulee", "convertie"] as const) ?? "active"));

  const [rows, resList, freeLots, eligible, stats] = await Promise.all([
    db.select({ r: reservations, lot: lots, res: residences.name, c: contacts, by: users.name }).from(reservations)
      .innerJoin(lots, eq(lots.id, reservations.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
      .innerJoin(contacts, eq(contacts.id, reservations.contactId)).leftJoin(users, eq(users.id, reservations.createdById))
      .where(and(...w)).orderBy(tab === "expire" ? reservations.expiresAt : desc(reservations.createdAt)).limit(500),
    db.select().from(residences).where(eq(residences.active, true)),
    db.select({ l: lots, res: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId)).where(eq(lots.status, "libre")),
    db.select().from(contacts).where(and(not(inArray(contacts.stage, ["perdu"])), isNull(contacts.archivedAt), mine)).orderBy(contacts.lastName).limit(3000),
    db.select({ status: reservations.status, type: reservations.type, d: reservations.discountStatus, n: count() }).from(reservations)
      .innerJoin(contacts, eq(contacts.id, reservations.contactId)).where(mine).groupBy(reservations.status, reservations.type, reservations.discountStatus),
  ]);
  const st = (f: (x: (typeof stats)[number]) => boolean) => stats.filter(f).reduce((a, x) => a + Number(x.n), 0);
  const filtered = q ? rows.filter(({ r, c, lot, res }) => `${r.ref} ${fullName(c)} ${res}-${lot.typology}-${lot.numero}`.toLowerCase().includes(q.toLowerCase())) : rows;
  const tabs = [
    ["active", "Actives", st((x) => x.status === "active")], ["expire", "Options à échéance", st((x) => x.status === "active" && x.type === "option")],
    ["remises", "Remises à valider", st((x) => x.status === "active" && x.d === "en_attente")], ["convertie", "Converties en vente", st((x) => x.status === "convertie")],
    ["expiree", "Expirées", st((x) => x.status === "expiree")], ["annulee", "Annulées", st((x) => x.status === "annulee")], ["all", "Toutes", st(() => true)],
  ] as const;

  return (
    <>
      <PageHeader eyebrow="Commercial" title="Réservations & Options" sub="Garantie contre la double réservation — un seul engagement actif par lot">
        <a href={`/api/export?kind=reservations&tab=${tab}`} className="btn-secondary">Export Excel</a>
        {can(u, "reserve") && (
          <ModalButton label="+ Nouvelle option / réservation" title="Option ou réservation" wide>
            <ReservationForm residences={resList} optionDays={rules.optionDays} approvalPct={can(u, "approveDiscount") ? undefined : rules.discountApprovalPct}
              contacts={eligible.map((c) => ({ id: c.id, label: `${fullName(c)} — ${(c.isClient && c.clientRef) || c.ref}` }))}
              lots={freeLots.map(({ l, res }) => ({ id: l.id, residenceId: l.residenceId, price: l.price, typology: l.typology, label: `${res}-${l.typology}-${l.numero}` }))} />
          </ModalButton>
        )}
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Kpi label="Options actives" value={st((x) => x.status === "active" && x.type === "option")} hint={`Durée : ${rules.optionDays} jours`} />
        <Kpi label="Réservations actives" value={st((x) => x.status === "active" && x.type === "reservation")} />
        <Kpi label="Remises à valider" value={st((x) => x.status === "active" && x.d === "en_attente")} tone={st((x) => x.status === "active" && x.d === "en_attente") ? "warn" : undefined} hint={`Seuil : ${rules.discountApprovalPct} %`} />
        <Kpi label="Converties en vente" value={st((x) => x.status === "convertie")} />
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex gap-1 overflow-x-auto">
          {tabs.map(([k, l, n]) => <Link key={k} href={`?tab=${k}`} className={`tab ${tab === k ? "tab-active" : ""}`}>{l} <span className="ml-1 text-[11px] text-muted">{n}</span></Link>)}
        </div>
        <form className="mb-2"><input type="hidden" name="tab" value={tab} /><input name="q" defaultValue={q} placeholder="Filtrer réf., client, lot…" className="input !w-64 !py-1.5" /></form>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1200px] text-[13px]">
          <thead><tr>{["Référence", "Réf lot", "Prospect", "Type", "Créée le", "Expiration", "Prix net (DZD)", "Remise", "Statut", "Actions"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{filtered.map(({ r, lot, res, c, by }) => {
            const soon = r.status === "active" && r.expiresAt && r.expiresAt.getTime() - Date.now() < 48 * 36e5;
            return (
              <tr key={r.id} className="hover:bg-cream/60">
                <td className="td"><span className="ref">{r.ref}</span><div className="text-[11px] text-muted">{by ?? ""}</div></td>
                <td className="td font-mono text-xs">{res}-{lot.typology}-{lot.numero}</td>
                <td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link></td>
                <td className="td">{r.type === "option" ? `Option ${rules.optionDays} j` : "Réservation"}</td><td className="td">{fmtDate(r.createdAt)}</td>
                <td className={`td ${soon ? "font-semibold text-warn" : ""}`}>{r.expiresAt ? fmtDateTime(r.expiresAt) : "—"}{soon && <div className="text-[10px]">expire bientôt</div>}</td>
                <td className="td whitespace-nowrap">{fmtDZD(r.netPrice)}</td>
                <td className="td whitespace-nowrap">{r.discount > 0 ? <>{fmtDZD(r.discount)}<div className="text-[11px] text-muted">{((r.discount / r.catalogPrice) * 100).toFixed(1)} %</div></> : "—"}
                  {r.discountStatus === "en_attente" && <Pill color="#B07A1F">à valider</Pill>}{r.discountStatus === "refusee" && <Pill color="#B2453A">refusée</Pill>}</td>
                <td className="td"><Pill color={RS[r.status][1]} dot>{RS[r.status][0]}</Pill></td>
                <td className="td"><ReservationRowActions id={r.id} active={r.status === "active" && can(u, "reserve")} isOption={r.type === "option"}
                  canSell={r.status === "active" && can(u, "manageSales") && r.discountStatus !== "en_attente"} canExtend={can(u, "extendOption")}
                  canApprove={can(u, "approveDiscount") && r.status === "active" && r.discountStatus === "en_attente"} /></td>
              </tr>
            );
          })}</tbody>
        </table>
        {filtered.length === 0 && <Empty>Aucune réservation dans cette vue.</Empty>}
      </div>
    </>
  );
}
