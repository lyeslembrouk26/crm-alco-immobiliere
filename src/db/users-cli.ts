import "dotenv/config";
import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { asc, eq, sql } from "drizzle-orm";
import * as s from "./schema";

/**
 * Dépannage des comptes depuis le serveur (quand plus personne ne peut se connecter) :
 *   npm run users -- list
 *   npm run users -- reset-password prenom.nom@domaine.dz   → réactive le compte + mot de passe provisoire
 * Avec Docker :  docker compose exec app npm run users -- reset-password admin@domaine.dz
 */
const CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function tempPassword() {
  let p = Array.from({ length: 12 }, () => CHARS[randomInt(CHARS.length)]).join("");
  if (!/\d/.test(p)) p = p.slice(0, 11) + String(randomInt(2, 10));
  return p;
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  const db = drizzle(pool, { schema: s });
  try {
    if (cmd === "list") {
      const rows = await db.select().from(s.users).orderBy(asc(s.users.role), asc(s.users.name));
      console.table(rows.map((u) => ({
        email: u.email, nom: u.name, role: u.role, actif: u.active ? "oui" : "NON",
        "mdp provisoire": u.mustChangePassword ? "oui" : "", "dernière connexion": u.lastLoginAt ? u.lastLoginAt.toLocaleString("fr-FR", { timeZone: process.env.APP_TIMEZONE || "Africa/Algiers" }) : "jamais",
      })));
    } else if (cmd === "reset-password" && arg) {
      const pass = tempPassword();
      const r = await db.update(s.users)
        .set({ passwordHash: await bcrypt.hash(pass, 10), mustChangePassword: true, active: true, passwordChangedAt: new Date() })
        .where(eq(sql`lower(${s.users.email})`, arg.trim().toLowerCase()))
        .returning({ id: s.users.id, name: s.users.name });
      if (!r.length) { console.error(`✖ Aucun utilisateur avec l'email ${arg}. Liste : npm run users -- list`); process.exitCode = 1; return; }
      await db.insert(s.auditLogs).values({ userId: null, action: "password", entity: "user", entityId: r[0].id, label: `Mot de passe de ${r[0].name} réinitialisé depuis le serveur (ligne de commande)` });
      console.log(`✓ Compte ${arg} actif — mot de passe provisoire : ${pass}`);
      console.log("  La personne devra le remplacer à sa prochaine connexion ; ses sessions ouvertes sont fermées.");
    } else {
      console.log("Usage :\n  npm run users -- list\n  npm run users -- reset-password email@domaine");
      process.exitCode = cmd ? 1 : 0;
    }
  } finally {
    await pool.end();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
