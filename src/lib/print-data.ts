import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { contacts, installments, lots, payments, residences, sales, users } from "@/db/schema";
import { allocate, saleTotals } from "./sales";

export async function loadSaleDoc(id: number) {
  const [row] = await db.select({ s: sales, c: contacts, lot: lots, res: residences, com: users }).from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
    .leftJoin(users, eq(users.id, sales.commercialId)).where(eq(sales.id, id));
  if (!row) return null;
  const [inst, pays] = await Promise.all([
    db.select().from(installments).where(eq(installments.saleId, id)).orderBy(asc(installments.position)),
    db.select().from(payments).where(eq(payments.saleId, id)).orderBy(asc(payments.paidAt), asc(payments.id)),
  ]);
  const states = allocate(inst, pays);
  return { ...row, inst, pays, states, totals: saleTotals(states, row.s.netPrice), lotRef: `${row.res.name}-${row.lot.typology}-${row.lot.numero}` };
}
