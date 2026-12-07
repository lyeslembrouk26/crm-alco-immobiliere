import "dotenv/config";
import { Pool } from "pg";

/** Vide entièrement la base (schéma public) — réservé au développement / aux démonstrations */
async function main() {
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) throw new Error("Refusé en production (ajoutez --force)");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;");
  await pool.end();
  console.log("✓ Base vidée");
}
main().catch((e) => { console.error(e); process.exit(1); });
