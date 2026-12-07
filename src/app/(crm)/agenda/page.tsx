import { parseId } from "@/lib/params";
import Link from "next/link";
import { and, eq, gte, inArray, isNull, lt, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { appointments, contacts, installments, lots, reservations, residencePhases, residences, sales, tasks, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { APP_TZ } from "@/lib/constants";
import { monthStr, todayStr } from "@/lib/dates";
import { fmtDZD, fmtTime, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Agenda" };
type Ev = { day: string; time?: string; label: string; href: string; kind: "rdv" | "task" | "option" | "due" | "delivery" | "phase" };
const KIND = {
  rdv: { label: "RDV", color: "#2F6F5A" }, task: { label: "Tâche", color: "#3B6FB6" }, option: { label: "Fin d'option", color: "#B07A1F" },
  due: { label: "Échéance", color: "#B2453A" }, delivery: { label: "Livraison", color: "#7A4FA0" }, phase: { label: "Phase chantier", color: "#8A8580" },
} as const;
const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ }).format(d);

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ m?: string; user?: string }> }) {
  const u = await requireUser();
  const p = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(p.m ?? "") ? p.m! : monthStr();
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1)), last = new Date(Date.UTC(y, mo, 0));
  const start = new Date(first); start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const end = new Date(last); end.setUTCDate(last.getUTCDate() + (7 - ((last.getUTCDay() + 6) % 7)) - 1);
  const from = new Date(start.getTime() - 864e5), to = new Date(end.getTime() + 2 * 864e5);
  const managers = can(u, "seeAllContacts") && u.role !== "hotesse";
  const who = managers ? parseId(p.user) : u.id;
  const scope = (col: typeof appointments.userId | typeof tasks.assignedToId): SQL | undefined => (who ? eq(col, who) : undefined);
  const { phases } = await getSettings();

  const [rdvs, tks, opts, dues, dels, phs, team] = await Promise.all([
    db.select({ a: appointments, c: contacts }).from(appointments).innerJoin(contacts, eq(contacts.id, appointments.contactId))
      .where(and(gte(appointments.scheduledAt, from), lt(appointments.scheduledAt, to), inArray(appointments.status, ["planifie", "honore"]), scope(appointments.userId))),
    db.select({ t: tasks, c: contacts }).from(tasks).innerJoin(contacts, eq(contacts.id, tasks.contactId))
      .where(and(gte(tasks.dueAt, from), lt(tasks.dueAt, to), eq(tasks.done, false), scope(tasks.assignedToId))),
    db.select({ r: reservations, c: contacts, lot: lots }).from(reservations).innerJoin(contacts, eq(contacts.id, reservations.contactId)).innerJoin(lots, eq(lots.id, reservations.lotId))
      .where(and(eq(reservations.status, "active"), eq(reservations.type, "option"), gte(reservations.expiresAt, from), lt(reservations.expiresAt, to), who ? or(eq(contacts.commercialId, who), isNull(contacts.commercialId)) : undefined)),
    can(u, "viewFinance") ? db.select({ i: installments, s: sales, c: contacts }).from(installments).innerJoin(sales, eq(sales.id, installments.saleId)).innerJoin(contacts, eq(contacts.id, sales.contactId))
      .where(and(gte(installments.dueDate, dayOf(from)), lt(installments.dueDate, dayOf(to)), inArray(sales.status, ["en_cours", "signe", "acte", "livre"]))) : Promise.resolve([]),
    db.select().from(residences).where(and(gte(residences.deliveryDate, dayOf(from)), lt(residences.deliveryDate, dayOf(to)))),
    managers ? db.select({ p: residencePhases, r: residences.name }).from(residencePhases).innerJoin(residences, eq(residences.id, residencePhases.residenceId))
      .where(and(isNull(residencePhases.reachedAt), gte(residencePhases.plannedDate, dayOf(from)), lt(residencePhases.plannedDate, dayOf(to)))) : Promise.resolve([]),
    managers ? db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.active, true), inArray(users.role, ["commercial", "hotesse", "adv", "marketing", "directeur"]))) : Promise.resolve([]),
  ]);
  const events: Ev[] = [
    ...rdvs.map(({ a, c }) => ({ day: dayOf(a.scheduledAt), time: fmtTime(a.scheduledAt), label: `${fullName(c)}${a.notes ? ` — ${a.notes}` : ""}`, href: `/fiche/${c.id}?tab=rdv`, kind: "rdv" as const })),
    ...tks.map(({ t, c }) => ({ day: dayOf(t.dueAt), time: fmtTime(t.dueAt), label: `${t.title} — ${fullName(c)}`, href: `/fiche/${c.id}?tab=taches`, kind: "task" as const })),
    ...opts.map(({ r, c, lot }) => ({ day: dayOf(r.expiresAt!), time: fmtTime(r.expiresAt), label: `${r.ref} · lot ${lot.numero} — ${fullName(c)}`, href: `/fiche/${c.id}?tab=ventes`, kind: "option" as const })),
    ...dues.map(({ i, s, c }) => ({ day: i.dueDate!, label: `${fullName(c)} · ${i.label} (${fmtDZD(i.amount)})`, href: `/ventes/${s.id}`, kind: "due" as const })),
    ...dels.map((r) => ({ day: r.deliveryDate!, label: `Livraison prévue : ${r.name}`, href: `/programmes/${r.id}`, kind: "delivery" as const })),
    ...phs.map(({ p: ph, r }) => ({ day: ph.plannedDate!, label: `${r} : ${phases.find((x) => x.key === ph.phaseKey)?.label ?? ph.phaseKey}`, href: `/programmes/${ph.residenceId}?tab=avancement`, kind: "phase" as const })),
  ];
  const days: string[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const today = todayStr();
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const label = first.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const q = (x: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ m: month, user: p.user, ...x }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader eyebrow="Pilotage" title="Agenda" sub={`RDV, relances, fins d'option, échéances et chantier — ${label}`}>
        {managers && (
          <form className="flex gap-2"><input type="hidden" name="m" value={month} />
            <select name="user" defaultValue={p.user ?? ""} className="input !w-auto"><option value="">Toute l'équipe</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <button className="btn-secondary">Afficher</button></form>
        )}
        <Link href={q({ m: prev })} className="btn-secondary">←</Link>
        <Link href={q({ m: monthStr() })} className="btn-secondary">Aujourd'hui</Link>
        <Link href={q({ m: next })} className="btn-secondary">→</Link>
        <a href="/api/agenda" className="btn-secondary" title="Importer dans Google Agenda, Outlook ou le calendrier du téléphone">Exporter (.ics)</a>
      </PageHeader>
      <div className="mb-3 flex flex-wrap gap-3 text-xs">{Object.entries(KIND).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: v.color }} />{v.label}</span>)}</div>
      <div className="card overflow-hidden">
        <div className="grid grid-cols-7 border-b border-line bg-[#f7f4ee] text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
          {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const list = events.filter((e) => e.day === d).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
            const out = d.slice(0, 7) !== month;
            return (
              <div key={d} className={`min-h-[120px] border-b border-r border-line/70 p-1.5 ${out ? "bg-cream/50" : ""} ${d === today ? "bg-mint/15" : ""}`}>
                <div className={`mb-1 text-right text-xs font-semibold ${d === today ? "text-brand" : out ? "text-muted/60" : "text-muted"}`}>{Number(d.slice(8))}</div>
                <div className="space-y-1">
                  {list.slice(0, 4).map((e, i) => (
                    <Link key={i} href={e.href} title={e.label} className="block truncate rounded px-1.5 py-0.5 text-[11px] hover:brightness-95" style={{ background: KIND[e.kind].color + "1A", color: KIND[e.kind].color }}>
                      {e.time && <b className="mr-1">{e.time}</b>}{e.label}
                    </Link>
                  ))}
                  {list.length > 4 && <div className="px-1.5 text-[10px] text-muted">+ {list.length - 4} autre(s)</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
