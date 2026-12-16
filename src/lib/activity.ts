import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Temps de connexion : chaque page ouverte et chaque battement (toutes les 60 s, onglet visible)
 * ajoute le temps écoulé depuis le précédent signal, dans la limite de 5 minutes (au-delà : pause, 30 s comptées).
 */
export async function touchActivity(userId: number) {
  await db.execute(sql`
    INSERT INTO user_activity (user_id, day, seconds, first_seen, last_seen)
    VALUES (${userId}, current_date, 30, now(), now())
    ON CONFLICT (user_id, day) DO UPDATE SET
      seconds = user_activity.seconds + CASE
        WHEN now() - user_activity.last_seen < interval '15 seconds' THEN 0
        WHEN now() - user_activity.last_seen <= interval '5 minutes' THEN extract(epoch FROM now() - user_activity.last_seen)::int
        ELSE 30 END,
      last_seen = CASE WHEN now() - user_activity.last_seen < interval '15 seconds' THEN user_activity.last_seen ELSE now() END`);
}
