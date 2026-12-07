import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Référence séquentielle annuelle : LEAD-2026-000001, CLI-…, RSV-… */
export async function nextRef(prefix: "LEAD" | "CLI" | "RSV" | "VTE" | "ENC" | "SAV", tx: Pick<typeof db, "execute"> = db) {
  const year = new Date().getFullYear();
  const key = `${prefix}-${year}`;
  const res = await tx.execute(sql`
    INSERT INTO counters (key, value) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
    RETURNING value`);
  const v = Number((res.rows[0] as { value: number }).value);
  return `${key}-${String(v).padStart(6, "0")}`;
}
