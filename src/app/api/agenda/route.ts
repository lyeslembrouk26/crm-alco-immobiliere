import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { appointments, contacts, salesCenters, tasks } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { fullName } from "@/lib/format";

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");

/** Export iCalendar de mes RDV et relances (90 prochains jours) */
export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const from = new Date(Date.now() - 864e5), to = new Date(Date.now() + 90 * 864e5);
  const [rdvs, tks] = await Promise.all([
    db.select({ a: appointments, c: contacts, sc: salesCenters }).from(appointments).innerJoin(contacts, eq(contacts.id, appointments.contactId)).leftJoin(salesCenters, eq(salesCenters.id, appointments.salesCenterId))
      .where(and(eq(appointments.userId, u.id), inArray(appointments.status, ["planifie"]), gte(appointments.scheduledAt, from), lt(appointments.scheduledAt, to))),
    db.select({ t: tasks, c: contacts }).from(tasks).innerJoin(contacts, eq(contacts.id, tasks.contactId))
      .where(and(eq(tasks.assignedToId, u.id), eq(tasks.done, false), gte(tasks.dueAt, from), lt(tasks.dueAt, to))),
  ]);
  const now = stamp(new Date());
  const ev = (uid: string, start: Date, minutes: number, summary: string, desc: string, loc = "") =>
    ["BEGIN:VEVENT", `UID:${uid}@crm`, `DTSTAMP:${now}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + minutes * 60e3))}`,
      `SUMMARY:${esc(summary)}`, `DESCRIPTION:${esc(desc)}`, loc && `LOCATION:${esc(loc)}`, "END:VEVENT"].filter(Boolean).join("\r\n");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CRM Promotion immobiliere//FR", "CALSCALE:GREGORIAN",
    ...rdvs.map(({ a, c, sc }) => ev(`rdv-${a.id}`, a.scheduledAt, 60, `RDV ${fullName(c)}`, `${a.notes}\nTél. ${c.phone}`, sc ? `${sc.name}, ${sc.address}` : "")),
    ...tks.map(({ t, c }) => ev(`task-${t.id}`, t.dueAt, 15, `${t.title} — ${fullName(c)}`, `Tél. ${c.phone}`)),
    "END:VCALENDAR"].join("\r\n");
  return new NextResponse(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="mon-agenda-crm.ics"' } });
}
