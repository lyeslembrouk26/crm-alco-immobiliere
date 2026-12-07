import { parseDay, parseId, parsePage } from "@/lib/params";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { Empty, PageHeader, Pill } from "@/components/ui";

export const metadata = { title: "Journal d'audit" };
type Row = { src: string; id: number; at: Date; label: string; kind: string; user_name: string | null; contact_id: number | null; contact_name: string | null };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePerm("admin");
  const p = await searchParams;
  const page = parsePage(p.page);
  const from = parseDay(p.from) ?? "1970-01-01", to = parseDay(p.to) ?? "2999-12-31";
  const uid = parseId(p.user);
  const q = p.q ? `%${p.q}%` : null;
  const rows = (await db.execute(sql`
    SELECT * FROM (
      SELECT 'fiche' src, e.id, e.created_at at, e.label, e.kind, u.name user_name, e.contact_id, upper(c.last_name) || ' ' || c.first_name contact_name, e.user_id
      FROM events e JOIN contacts c ON c.id = e.contact_id LEFT JOIN users u ON u.id = e.user_id WHERE e.important
      UNION ALL
      SELECT 'systeme' src, a.id, a.created_at at, a.label, a.action kind, u.name user_name, NULL, NULL, a.user_id
      FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    ) x
    WHERE x.at >= ${from}::date AND x.at < (${to}::date + 1)
      ${uid ? sql`AND x.user_id = ${uid}` : sql``}
      ${p.src ? sql`AND x.src = ${p.src}` : sql``}
      ${q ? sql`AND (x.label ILIKE ${q} OR x.contact_name ILIKE ${q})` : sql``}
    ORDER BY x.at DESC LIMIT 51 OFFSET ${(page - 1) * 50}`)).rows as Row[];
  const team = await db.select({ id: users.id, name: users.name }).from(users);
  const qs = (x: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ ...p, ...x }).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageHeader eyebrow="Administration" title="Journal d'audit" sub="Traçabilité : connexions, changements d'étape, réservations, ventes, encaissements, prix, paramètres, utilisateurs" />
      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input name="q" defaultValue={p.q} placeholder="Rechercher…" className="input lg:col-span-2" />
        <select name="user" defaultValue={p.user ?? ""} className="input"><option value="">Tous les utilisateurs</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select name="src" defaultValue={p.src ?? ""} className="input"><option value="">Fiches + système</option><option value="fiche">Fiches clients</option><option value="systeme">Système</option></select>
        <div className="flex gap-2 lg:col-span-2"><input type="date" name="from" defaultValue={p.from} className="input" /><input type="date" name="to" defaultValue={p.to} className="input" /><button className="btn-primary">Filtrer</button></div>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px] text-[13px]">
          <thead><tr>{["Date", "Utilisateur", "Origine", "Fiche", "Événement"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 50).map((r) => (
            <tr key={`${r.src}-${r.id}`}><td className="td whitespace-nowrap">{fmtDateTime(r.at)}</td><td className="td">{r.user_name ?? "Système"}</td>
              <td className="td"><Pill color={r.src === "fiche" ? "#3B6FB6" : "#7A4FA0"}>{r.src === "fiche" ? "Fiche" : r.kind}</Pill></td>
              <td className="td">{r.contact_id ? <Link href={`/fiche/${r.contact_id}?tab=audit`} className="hover:text-brand">{r.contact_name}</Link> : "—"}</td><td className="td">{r.label}</td></tr>
          ))}</tbody>
        </table>
        {rows.length === 0 && <Empty>Aucun événement.</Empty>}
      </div>
      <div className="mt-4 flex justify-center gap-3">
        {page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn-secondary">← Plus récents</Link>}
        {rows.length > 50 && <Link href={qs({ page: String(page + 1) })} className="btn-secondary">Plus anciens →</Link>}
      </div>
    </>
  );
}
