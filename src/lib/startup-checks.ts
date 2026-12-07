/**
 * En production, on refuse de démarrer avec une configuration dangereuse
 * plutôt que de tourner « à moitié » (sessions non signées, base absente…).
 */
export function checkProductionConfig() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const problems: string[] = [];
  if ((process.env.AUTH_SECRET ?? "").length < 32 && !process.env.VERCEL) problems.push("AUTH_SECRET manquant ou trop court (32 caractères minimum)");
  if (!process.env.DATABASE_URL) problems.push("DATABASE_URL manquant");
  if (problems.length) {
    console.error(`\n✖ Configuration invalide :\n  - ${problems.join("\n  - ")}\n  Corrigez le fichier .env puis redémarrez.\n`);
    process.exit(1);
  }
  for (const k of ["CRON_SECRET", "SITE_API_KEY"] as const) {
    const v = process.env[k] ?? "";
    if (v && (v.length < 16 || /change|a-changer|test/i.test(v))) console.warn(`⚠ ${k} semble être une valeur d'exemple : remplacez-la par une valeur aléatoire.`);
  }
}
