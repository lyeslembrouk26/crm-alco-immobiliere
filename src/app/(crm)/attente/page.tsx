import Link from "next/link";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, residences, users, waitlist } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Empty, PageHeader, Pill } from "@/components/ui";
import { WaitlistActions } from "@/components/waitlist-actions";

export const metadata = { title: "Liste d'attente" };

export default async function AttentePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const u = await requireUser();
  const { status = "open" } = await searchParams;
  const rows = await db.select({ w: waitlist, c: contacts, res: residences.name, com: users.name }).from(waitlist)
    .innerJoin(contacts, eq(contacts.id, waitlist.contactId)).leftJoin(residences, eq(residences.id, waitlist.residenceId)).leftJoin(users, eq(users.id, contacts.commercialId))
    .where(and(status === "open" ? inArray(waitlist.status, ["active", "notifie"]) : inArray(waitlist.status, ["satisfait", "annule"]),
      can(u, "seeAllContacts") ? undefined : or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId))))
    .orderBy(desc(waitlist.createdAt));
  const free = await db.select().from(lots).where(eq(lots.status, "libre"));
  const matches = (w: (typeof rows)[number]["w"]) => free.filter((l) => (!w.residenceId || l.residenceId === w.residenceId) && (!w.typology || l.typology === w.typology) && (!w.budgetMax || l.price <= w.budgetMax)).length;
  return (
    <>
      <PageHeader eyebrow="Produit" title="Liste d'attente" sub="Les prospects dont le besoin n'est pas couvert par le stock — prévenus automatiquement dès qu'un lot correspondant se libère" />
      <div className="mb-4 flex gap-1 border-b border-line">
        {[["open", "En attente"], ["closed", "Clôturées"]].map(([k, l]) => <Link key={k} href={`?status=${k}`} className={`tab ${status === k ? "tab-active" : ""}`}>{l}</Link>)}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px] text-[13px]">
          <thead><tr>{["Prospect", "Commercial", "Résidence", "Typologie", "Budget max", "Inscrit le", "Lots libres correspondants", "Statut", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ w, c, res, com }) => {
            const m = matches(w);
            return (
              <tr key={w.id} className="hover:bg-cream/60">
                <td className="td"><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="text-[11px] text-muted">{c.phone}</div></td>
                <td className="td">{com ?? "—"}</td><td className="td">{res ?? "Toutes"}</td><td className="td">{w.typology || "Toutes"}</td>
                <td className="td">{w.budgetMax ? fmtDZD(w.budgetMax) : "—"}</td><td className="td">{fmtDate(w.createdAt)}</td>
                <td className="td">{m ? <Link href={`/stock?${w.residenceId ? `residence=${w.residenceId}&` : ""}${w.typology ? `typology=${encodeURIComponent(w.typology)}&` : ""}status=libre`} className="font-semibold text-ok">{m} disponible(s) →</Link> : <span className="text-muted">0</span>}</td>
                <td className="td">{w.status === "notifie" ? <Pill color="#B07A1F">Notifié le {fmtDate(w.notifiedAt)}</Pill> : w.status === "active" ? <Pill color="#3B6FB6">En attente</Pill> : <Pill color="#8A8580">{w.status}</Pill>}</td>
                <td className="td"><WaitlistActions id={w.id} status={w.status} /></td>
              </tr>
            );
          })}</tbody>
        </table>
        {rows.length === 0 && <Empty>Personne en liste d'attente.</Empty>}
      </div>
    </>
  );
}
