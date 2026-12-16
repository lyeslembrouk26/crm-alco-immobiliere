#!/bin/sh
# Démarrage du conteneur « app » : migrations → données de base → serveur Next.js
set -e
cd "$(dirname "$0")/.."

echo "[crm] Migrations de la base de données…"
node_modules/.bin/tsx src/db/migrate.ts

if [ "${ALCO_INIT:-1}" = "1" ]; then
  echo "[crm] Mise en service ALCO (une seule fois : comptes de l'équipe, résidences, prospects ; ensuite : comptes manquants uniquement)…"
  node_modules/.bin/tsx src/db/alco-init.ts
else
  echo "[crm] Données de base (référentiels, modèles, administrateur initial s'il n'existe aucun administrateur)…"
  node_modules/.bin/tsx src/db/seed.ts
fi

echo "[crm] Démarrage du serveur (port ${PORT:-3000})"
exec node_modules/.bin/next start -p "${PORT:-3000}"
