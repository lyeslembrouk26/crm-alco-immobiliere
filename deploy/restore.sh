#!/usr/bin/env bash
# Restauration d'une sauvegarde (remplace TOUTES les données actuelles) :
#   sudo bash deploy/restore.sh backups/crm-2026-11-20.dump [backups/documents-2026-11-20.tar.gz]
set -euo pipefail
cd "$(dirname "$0")/.."
dump=${1:-}
docs=${2:-}
if [ -z "$dump" ] || [ ! -f "$dump" ]; then
  echo "Usage : sudo bash deploy/restore.sh backups/crm-AAAA-MM-JJ.dump [backups/documents-AAAA-MM-JJ.tar.gz]"
  echo "Sauvegardes disponibles (plus récentes d'abord) :"
  find backups -maxdepth 1 -type f \( -name '*.dump' -o -name '*.tar.gz' \) -printf '%T@ %f\n' 2>/dev/null | sort -rn | head -n 20 | cut -d' ' -f2- | sed 's/^/   /'
  exit 1
fi
[ -z "$docs" ] || [ -f "$docs" ] || { echo "✖ Fichier documents introuvable : $docs"; exit 1; }

echo "⚠ Les données actuelles du CRM vont être REMPLACÉES par : $dump ${docs:+ + $docs}"
read -rp "  Tapez RESTAURER pour confirmer : " answer
[ "$answer" = "RESTAURER" ] || { echo "Annulé."; exit 1; }

echo "▶ Filet de sécurité : sauvegarde de l'état actuel"
bash deploy/backup-now.sh

echo "▶ Arrêt de l'application"
docker compose stop app scheduler

echo "▶ Restauration de la base"
docker compose exec -T db psql -U crm -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS crm WITH (FORCE);" -c "CREATE DATABASE crm OWNER crm;"
docker compose exec -T db pg_restore -U crm -d crm --no-owner --exit-on-error < "$dump"

if [ -n "$docs" ]; then
  echo "▶ Restauration des documents"
  docker compose run --rm --no-deps -T --entrypoint sh app -c 'find /data/uploads -mindepth 1 -delete && tar -xzf - -C /data/uploads' < "$docs"
fi

echo "▶ Redémarrage"
docker compose up -d
echo "✓ Restauration terminée."
