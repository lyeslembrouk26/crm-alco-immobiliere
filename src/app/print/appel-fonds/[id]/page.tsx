import { parseId } from "@/lib/params";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { installments } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { loadSaleDoc } from "@/lib/print-data";
import { PrintDoc } from "@/components/print-doc";
import { FundsCallLetter } from "@/components/funds-call";

export default async function PrintFundsCall({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("viewFinance");
  const id = parseId((await params).id);
  if (!id) notFound();
  const [i] = await db.select().from(installments).where(eq(installments.id, id));
  if (!i) notFound();
  const d = await loadSaleDoc(i.saleId);
  if (!d) notFound();
  return <PrintDoc title="Appel de fonds" subtitle={d.res.name} refNo={`${d.s.ref} · T${i.position}`} date={i.calledAt ?? new Date()}><FundsCallLetter d={d} installmentId={i.id} /></PrintDoc>;
}
