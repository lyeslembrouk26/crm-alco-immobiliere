/** Démarrage du serveur : vérifications de configuration (côté Node.js uniquement) */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkProductionConfig } = await import("./lib/startup-checks");
    checkProductionConfig();
  }
}
