#!/bin/sh
# Démarrage du conteneur « app » : migrations → données de base → serveur Next.js
set -e
cd "$(dirname "$0")/.."

echo "[crm] Migrations de la base de données…"
node_modules/.bin/tsx src/db/migrate.ts

echo "[crm] Données de base (référentiels, modèles, administrateur initial s'il n'existe aucun administrateur)…"
node_modules/.bin/tsx src/db/seed.ts

echo "[crm] Démarrage du serveur (port ${PORT:-3000})"
exec node_modules/.bin/next start -p "${PORT:-3000}"
