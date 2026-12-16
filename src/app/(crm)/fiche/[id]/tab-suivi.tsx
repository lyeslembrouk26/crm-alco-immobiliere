import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activities, appointments, documents, events, salesCenters, tasks, users, visits, type Contact } from "@/db/schema";
import { addActivity, addAppointment, addTask, correctVisit, uploadDocuments } from "@/app/actions/fiche";
import { ACTIVITY_TYPES, activityLabel, DOC_CATEGORIES } from "@/lib/constants";
import { toInputDateTime, todayStr } from "@/lib/dates";
import { fmtDate, fmtDateTime, fmtMinutes, fmtTime } from "@/lib/format";
import { Empty } from "@/components/ui";
import { ActionForm, DeleteDoc, DropZone, PositionSender, RdvStatus, TaskToggle, VisitButtons } from "@/components/fiche/client";

type Center = { id: number; name: string; address: string; mapsUrl: string };

export async function TabTimeline({ id }: { id: number }) {
  const evts = await db.select({ e: events, by: users.name }).from(events).leftJoin(users, eq(users.id, events.userId)).where(eq(events.contactId, id)).orderBy(desc(events.createdAt));
  return (
    <div className="card p-5">
      {evts.length === 0 && <Empty>Aucun événement.</Empty>}
      <ol className="relative ml-2 border-l border-line">
        {evts.map(({ e, by }) => (
          <li key={e.id} className="mb-4 ml-5">
            <span className={`absolute -left-[7px] mt-1 size-3.5 rounded-full border-2 border-card ${e.important ? "bg-brand" : "bg-line"}`} />
            <div className="text-[13px] font-medium">{e.label}</div>
            <div className="text-xs text-muted">{fmtDateTime(e.createdAt)} · {by ?? "Système"}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export async function TabAudit({ id }: { id: number }) {
  const evts = await db.select({ e: events, by: users.name }).from(events).leftJoin(users, eq(users.id, events.userId)).where(eq(events.contactId, id)).orderBy(desc(events.createdAt));
  const rows = evts.filter(({ e }) => e.important);
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-[13px]"><thead><tr><th className="th">Date</th><th className="th">Changement</th><th className="th">Par</th></tr></thead>
        <tbody>{rows.map(({ e, by }) => (
          <tr key={e.id}><td className="td whitespace-nowrap">{fmtDateTime(e.createdAt)}</td><td className="td">{e.label}</td><td className="td">{by ?? "Système"}</td></tr>
        ))}</tbody></table>
      {rows.length === 0 && <Empty>Aucun changement important.</Empty>}
    </div>
  );
}

export async function TabActivites({ c, centers }: { c: Contact; centers: Center[] }) {
  const [acts, vis] = await Promise.all([
    db.select({ a: activities, by: users.name }).from(activities).leftJoin(users, eq(users.id, activities.userId)).where(eq(activities.contactId, c.id)).orderBy(desc(activities.createdAt)),
    db.select({ v: visits, center: salesCenters.name }).from(visits).leftJoin(salesCenters, eq(salesCenters.id, visits.salesCenterId)).where(eq(visits.contactId, c.id)).orderBy(desc(visits.arrivalAt)),
  ]);
  const openVisit = vis.find((x) => !x.v.departureAt)?.v;
  const visitState = !openVisit ? "none" : openVisit.takenAt ? "taken" : "arrived";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="card p-5"><h3 className="mb-1 text-lg font-semibold">Accueil du visiteur</h3>
          <p className="mb-3 text-xs text-muted">Horodatez l'arrivée, la prise en charge et le départ : ces temps alimentent le tableau de bord.</p>
          <VisitButtons id={c.id} centers={centers} state={visitState} />
          <div className="mt-4 space-y-3">
            {vis.map(({ v, center }) => (
              <details key={v.id} className="rounded-lg border border-line bg-white p-3 text-[13px]">
                <summary className="cursor-pointer">{fmtDate(v.arrivalAt)} · {center ?? "—"} · arrivée {fmtTime(v.arrivalAt)}, prise en charge {fmtTime(v.takenAt)}, départ {fmtTime(v.departureAt)}
                  <span className="text-muted"> — attente {fmtMinutes(v.takenAt ? (v.takenAt.getTime() - v.arrivalAt.getTime()) / 6e4 : null)}</span></summary>
                <ActionForm action={correctVisit.bind(null, c.id, v.id)} className="mt-3 grid gap-2 sm:grid-cols-3" submit="Corriger l'heure">
                  {(["arrivalAt", "takenAt", "departureAt"] as const).map((k) => (
                    <div key={k}><label className="label">{k === "arrivalAt" ? "Arrivée" : k === "takenAt" ? "Prise en charge" : "Départ"}</label>
                      <input type="datetime-local" name={k} className="input" defaultValue={toInputDateTime(v[k])} /></div>
                  ))}
                </ActionForm>
              </details>
            ))}
          </div>
        </div>
        <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Envoyer la position d'un sales center</h3><PositionSender id={c.id} phone={c.phone} centers={centers} /></div>
        <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Ajouter une note</h3>
          <ActionForm action={addActivity.bind(null, c.id)} className="grid gap-3" submit="Ajouter" resetOnOk>
            <select name="type" className="input">{ACTIVITY_TYPES.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
            <textarea name="content" rows={3} className="input" placeholder="Compte rendu, demande du client…" required />
          </ActionForm>
        </div>
      </div>
      <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Historique des activités</h3>
        {acts.length === 0 && <Empty>Aucune activité.</Empty>}
        <ul className="space-y-3">{acts.map(({ a, by }) => (
          <li key={a.id} className="rounded-lg border border-line bg-white p-3"><div className="flex justify-between text-xs"><span className="badge bg-brand/10 text-brand">{activityLabel(a.type)}</span><span className="text-muted">{fmtDateTime(a.createdAt)} · {by ?? "—"}</span></div>
            <p className="mt-1.5 whitespace-pre-line text-[13px]">{a.content}</p></li>
        ))}</ul>
      </div>
    </div>
  );
}

export async function TabDocuments({ id }: { id: number }) {
  const docs = await db.select().from(documents).where(eq(documents.contactId, id)).orderBy(desc(documents.createdAt));
  return (
    <div className="space-y-4">
      <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Ajouter des pièces justificatives</h3>
        <ActionForm action={uploadDocuments.bind(null, id)} className="grid gap-3" submit="Téléverser" resetOnOk>
          <DropZone />
          <select name="category" className="input">{DOC_CATEGORIES.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>
        </ActionForm></div>
      <div className="grid gap-4 md:grid-cols-2">
        {DOC_CATEGORIES.map((cat) => {
          const list = docs.filter((d) => d.category === cat.key);
          return (
            <div key={cat.key} className="card p-5"><h3 className="mb-2 font-semibold">{cat.label} <span className="text-sm text-muted">({list.length})</span></h3>
              {list.length === 0 ? <p className="text-sm text-muted">Aucun document.</p> : (
                <ul className="space-y-2">{list.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-[13px]">
                    <a href={`/api/documents/${d.id}`} target="_blank" className="truncate text-brand hover:underline">{d.filename}</a>
                    <span className="flex shrink-0 items-center gap-3 text-xs text-muted">{(d.size / 1024).toFixed(0)} Ko · {fmtDate(d.createdAt)}<DeleteDoc contactId={id} docId={d.id} /></span>
                  </li>))}</ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export async function TabTaches({ id }: { id: number }) {
  const [tks, team] = await Promise.all([
    db.select().from(tasks).where(eq(tasks.contactId, id)).orderBy(asc(tasks.done), asc(tasks.dueAt)),
    db.select({ id: users.id, name: users.name, active: users.active }).from(users).orderBy(asc(users.name)),
  ]);
  const name = (uid?: number | null) => team.find((t) => t.id === uid)?.name ?? "—";
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Nouveau rappel / tâche</h3>
        <p className="mb-3 text-[12px] text-muted">À l&apos;heure prévue, le commercial reçoit une notification de rappel dans le CRM.</p>
        <ActionForm action={addTask.bind(null, id)} className="grid grid-cols-2 gap-3" submit="Créer" resetOnOk>
          <div className="col-span-2"><label className="label">Titre</label><input name="title" className="input" required placeholder="Rappeler pour la simulation de crédit" /></div>
          <div className="col-span-2"><label className="label">Type</label><select name="kind" className="input"><option value="rappel">Rappel (notification)</option><option value="appel">Appel à passer</option><option value="relance">Relance</option><option value="autre">Autre</option></select></div>
          <div><label className="label">Date</label><input type="date" name="date" className="input" required defaultValue={todayStr(1)} /></div>
          <div><label className="label">Heure</label><input type="time" name="time" className="input" defaultValue="10:00" /></div>
          <div className="col-span-2"><label className="label">Pour</label><select name="assignedToId" className="input" defaultValue=""><option value="">Commercial du prospect</option>{team.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        </ActionForm></div>
      <div className="card overflow-x-auto">
        <table className="w-full text-[13px]"><thead><tr><th className="th">Tâche</th><th className="th">Échéance</th><th className="th">Assignée à</th><th className="th">Fait</th></tr></thead>
          <tbody>{tks.map((t) => (
            <tr key={t.id} className={t.done ? "opacity-50" : ""}><td className="td">{t.title}</td>
              <td className={`td ${!t.done && t.dueAt < new Date() ? "font-semibold text-bad" : ""}`}>{fmtDateTime(t.dueAt)}</td>
              <td className="td">{name(t.assignedToId)}</td><td className="td"><TaskToggle contactId={id} taskId={t.id} done={t.done} /></td></tr>
          ))}</tbody></table>
        {tks.length === 0 && <Empty>Aucune tâche.</Empty>}
      </div>
    </div>
  );
}

export async function TabRdv({ id, centers }: { id: number; centers: Center[] }) {
  const [rdvs, team] = await Promise.all([
    db.select({ r: appointments, center: salesCenters.name }).from(appointments).leftJoin(salesCenters, eq(salesCenters.id, appointments.salesCenterId)).where(eq(appointments.contactId, id)).orderBy(desc(appointments.scheduledAt)),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);
  const name = (uid?: number | null) => team.find((t) => t.id === uid)?.name ?? "—";
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <div className="card p-5"><h3 className="mb-3 text-lg font-semibold">Planifier un RDV</h3>
        <ActionForm action={addAppointment.bind(null, id)} className="grid grid-cols-2 gap-3" submit="Planifier" resetOnOk>
          <div><label className="label">Date</label><input type="date" name="date" className="input" required defaultValue={todayStr(1)} /></div>
          <div><label className="label">Heure</label><input type="time" name="time" className="input" defaultValue="10:00" /></div>
          <div className="col-span-2"><label className="label">Lieu</label><select name="salesCenterId" className="input"><option value="">—</option>{centers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="col-span-2"><label className="label">Notes</label><input name="notes" className="input" placeholder="Visite de l'appartement témoin" /></div>
        </ActionForm></div>
      <div className="card overflow-x-auto">
        <table className="w-full text-[13px]"><thead><tr><th className="th">Date</th><th className="th">Lieu</th><th className="th">Commercial</th><th className="th">Notes</th><th className="th">Statut</th></tr></thead>
          <tbody>{rdvs.map(({ r, center }) => (
            <tr key={r.id}><td className="td whitespace-nowrap">{fmtDateTime(r.scheduledAt)}</td><td className="td">{center ?? "—"}</td><td className="td">{name(r.userId)}</td><td className="td">{r.notes || "—"}</td>
              <td className="td"><RdvStatus contactId={id} id={r.id} status={r.status} /></td></tr>
          ))}</tbody></table>
        {rdvs.length === 0 && <Empty>Aucun RDV.</Empty>}
      </div>
    </div>
  );
}
