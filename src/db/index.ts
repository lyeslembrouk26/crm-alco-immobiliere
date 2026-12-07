import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Neon / Vercel : connexion directe (DATABASE_URL_UNPOOLED) — le pooler refuse le paramètre « options »
const g = globalThis as unknown as { __pgPool?: Pool };
const pool = g.__pgPool ?? new Pool({
  connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, max: process.env.VERCEL ? 3 : 10,
  // date_trunc / to_char dans le fuseau de l'agence
  options: `-c timezone=${process.env.APP_TIMEZONE || "Africa/Algiers"}`,
});
if (process.env.NODE_ENV !== "production") g.__pgPool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
