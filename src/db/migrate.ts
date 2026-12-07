import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Applique les migrations en attente. Attend la base jusqu'à 60 s (démarrage du serveur, retour de courant…). */
async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  for (let i = 1; ; i++) {
    try { await pool.query("select 1"); break; } catch (e) {
      if (i >= 30) throw e;
      console.log(`… base de données pas encore prête (${i}/30), nouvel essai dans 2 s`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  console.log("✓ Migrations appliquées");
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
