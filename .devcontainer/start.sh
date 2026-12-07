#!/usr/bin/env bash
# Démo en ligne : version de production (rapide, sans messages de développement)
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-*.app.github.dev}"
if [ ! -f .next/BUILD_ID ] || [ -n "$(find src -newer .next/BUILD_ID -print -quit)" ]; then
  echo "Préparation de la version de production (1 à 2 minutes)…"
  npm run build
fi
exec npm start -- -H 0.0.0.0 -p 3000
