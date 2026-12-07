import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contacts, lots, reservations, residences, users } from "@/db/schema";
import { loadContactFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { amountInWords, fmtDate, fmtDateTime, fmtDZD, politeName } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { DocSection, DocTable, PrintDoc, Signatures } from "@/components/print-doc";

export default async function PrintReservation({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const [row] = await db.select({ r: reservations, lot: lots, res: residences, c: contacts, by: users.name }).from(reservations)
    .innerJoin(lots, eq(lots.id, reservations.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .innerJoin(contacts, eq(contacts.id, reservations.contactId)).leftJoin(users, eq(users.id, reservations.createdById))
    .where(eq(reservations.id, parseId((await params).id) ?? 0));
  if (!row) notFound();
  if (!(await loadContactFor(u, row.c.id).catch(() => null))) notFound();
  const { r, lot, res, c, by } = row;
  const { company } = await getSettings();
  const isOption = r.type === "option";
  return (
    <PrintDoc title={isOption ? "Bon d'option" : "Bon de réservation"} subtitle={res.name} refNo={r.ref} date={r.createdAt}>
      <DocSection title="Réservataire">
        <DocTable cols={2} rows={[["Nom", politeName(c)], ["Né(e) le / à", [c.birthDate && fmtDate(c.birthDate), c.birthPlace].filter(Boolean).join(" à ")], ["Pièce d'identité", c.idNumber], ["Adresse", c.address], ["Téléphone", c.phone], ["Email", c.email], ["Dossier", c.clientRef ?? c.ref]]} />
      </DocSection>
      <DocSection title="Bien réservé">
        <DocTable cols={2} rows={[["Programme", `${res.name}${res.commune ? ` — ${res.commune}` : ""}`], ["Lot", `${lot.building ? `Bloc ${lot.building} · ` : ""}${lot.numero} (${lot.propertyType} ${lot.typology})`], ["Surface", lot.surface ? `${Number(lot.surface)} m²` : "—"], ["Étage", lot.floor ?? "—"], ["Orientation", lot.orientation], ["Livraison prévue", fmtDate(res.deliveryDate)]]} />
      </DocSection>
      <DocSection title="Conditions financières">
        <DocTable cols={2} rows={[["Prix catalogue", fmtDZD(r.catalogPrice)], ["Remise consentie", r.discount ? `${fmtDZD(r.discount)}${r.discountStatus === "en_attente" ? " (sous réserve de validation)" : ""}` : "—"], ["Prix net", <b key="n">{fmtDZD(r.netPrice)}</b>], ["Soit en lettres", `${amountInWords(r.netPrice)} dinars algériens`]]} />
      </DocSection>
      <DocSection title={isOption ? "Durée de l'option" : "Engagement"}>
        <p className="text-[12px]">{isOption
          ? <>Le lot ci-dessus est bloqué au profit du réservataire jusqu'au <b>{fmtDateTime(r.expiresAt)}</b>. À défaut de confirmation avant cette date, l'option devient caduque et le lot est remis à la vente, sans formalité.</>
          : <>La présente réservation engage les parties dans les conditions ci-dessus jusqu'à la signature du contrat de vente sur plans devant notaire, conformément à la réglementation en vigueur. Le paiement s'effectuera selon l'échéancier remis au réservataire.</>}</p>
        {r.notes && <p className="mt-2 text-[12px]">Conditions particulières : {r.notes}</p>}
      </DocSection>
      <p className="text-[11px] text-[#5b6763]">Établi par {by ?? "—"} — {company.name}.</p>
      <Signatures left="Le réservataire (lu et approuvé)" right={`Pour ${company.name}`} />
    </PrintDoc>
  );
}
