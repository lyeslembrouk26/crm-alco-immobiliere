#!/usr/bin/env bash
# Démo en ligne : dépendances, base de démonstration, comptes de test
set -e
npm ci
if [ ! -f .env ]; then
  cat > .env <<ENV
DATABASE_URL=postgres://crm:crm@db:5432/crm
AUTH_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
CRON_SECRET=$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")
APP_TIMEZONE=Africa/Algiers
UPLOAD_DIR=./uploads
ENV
fi
npm run db:migrate
npm run db:demo || echo "Démo déjà chargée"
echo "✓ Prêt — identifiants : admin@crm.local / Admin2026!  (équipe : dg@demo.dz, karim@demo.dz… / Demo2026!)"
