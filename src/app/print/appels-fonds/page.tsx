import { notFound } from "next/navigation";
import { parseId } from "@/lib/params";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { installments, lots, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { loadSaleDoc } from "@/lib/print-data";
import { getSettings } from "@/lib/settings";
import { PrintDoc } from "@/components/print-doc";
import { FundsCallLetter } from "@/components/funds-call";

/** Impression groupée des lettres d'appel de fonds d'une phase (une page par acquéreur) */
export default async function PrintFundsCalls({ searchParams }: { searchParams: Promise<{ residence?: string; phase?: string }> }) {
  await requirePerm("viewFinance");
  const { residence: rawResidence, phase } = await searchParams;
  const residence = parseId(rawResidence);
  if (!residence || !phase) notFound();
  const { phases } = await getSettings();
  const rows = await db.select({ i: installments }).from(installments).innerJoin(sales, eq(sales.id, installments.saleId)).innerJoin(lots, eq(lots.id, sales.lotId))
    .where(and(eq(lots.residenceId, residence), eq(installments.phaseKey, phase ?? ""), isNotNull(installments.calledAt), inArray(sales.status, ["en_cours", "signe", "acte", "livre"])));
  const docs = (await Promise.all(rows.map(async ({ i }) => ({ i, d: await loadSaleDoc(i.saleId) })))).filter((x) => x.d && x.d.states.find((s) => s.id === x.i.id)?.remaining);
  const label = phases.find((p) => p.key === phase)?.label ?? phase;
  if (!docs.length) return <PrintDoc title="Appels de fonds" subtitle={label}><p>Aucun appel de fonds en attente de règlement pour cette phase.</p></PrintDoc>;
  return <PrintDoc title="Appel de fonds" subtitle={label} pages={docs.map(({ i, d }) => <FundsCallLetter key={i.id} d={d!} installmentId={i.id} />)} />;
}
