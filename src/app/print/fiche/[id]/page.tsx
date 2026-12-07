import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activities, projects, residences, users } from "@/db/schema";
import { loadContactFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { activityLabel, FINANCINGS, HORIZONS, stageOf } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtDZD, politeName } from "@/lib/format";
import { DocSection, DocTable, PrintDoc } from "@/components/print-doc";

export default async function PrintFiche({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const id = parseId((await params).id);
  const c = id ? await loadContactFor(u, id).catch(() => null) : null;
  if (!c) notFound();
  const [[p], acts, [com]] = await Promise.all([
    db.select({ p: projects, res: residences.name }).from(projects).leftJoin(residences, eq(residences.id, projects.residenceId)).where(and(eq(projects.contactId, c.id), eq(projects.isPrimary, true))),
    db.select({ a: activities, by: users.name }).from(activities).leftJoin(users, eq(users.id, activities.userId)).where(eq(activities.contactId, c.id)).orderBy(desc(activities.createdAt)).limit(15),
    c.commercialId ? db.select().from(users).where(eq(users.id, c.commercialId)) : Promise.resolve([]),
  ]);
  return (
    <PrintDoc title="Fiche client" subtitle={stageOf(c.stage).label} refNo={c.clientRef ?? c.ref}>
      <div className="grid grid-cols-2 gap-6">
        <DocSection title="Identité"><DocTable rows={[["Nom", politeName(c)], ["Téléphone", [c.phone, c.phone2].filter(Boolean).join(" · ")], ["Email", c.email], ["Adresse", c.address], ["Profession", c.activity], ["Né(e) le", c.birthDate ? fmtDate(c.birthDate) : ""], ["Pièce d'identité", c.idNumber]]} /></DocSection>
        <DocSection title="Projet"><DocTable rows={[["Résidence", p?.res ?? ""], ["Typologie", p?.p.typology ?? ""], ["Budget", fmtDZD(p?.p.budget)], ["Horizon", HORIZONS.find((h) => h.key === c.purchaseHorizon)?.label ?? ""], ["Financement", FINANCINGS.find((f) => f.key === c.financing)?.label ?? ""], ["Score", `${c.score} pts · ${c.priority}`], ["Commercial", com?.name ?? ""]]} /></DocSection>
      </div>
      <DocSection title="Dernières activités">
        <table className="w-full text-[11.5px]"><tbody>{acts.map(({ a, by }) => (
          <tr key={a.id} className="border-b border-[#ece7dc] align-top"><td className="w-[22%] py-1">{fmtDateTime(a.createdAt)}</td><td className="w-[14%]">{activityLabel(a.type)}</td><td>{a.content}</td><td className="w-[16%] text-right text-[#5b6763]">{by}</td></tr>
        ))}</tbody></table>
      </DocSection>
    </PrintDoc>
  );
}
