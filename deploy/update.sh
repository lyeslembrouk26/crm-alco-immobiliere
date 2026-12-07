#!/usr/bin/env bash
# Mise à jour du CRM : remplacez d'abord les fichiers du projet par la nouvelle version
# (en gardant .env et le dossier backups/), puis :   sudo bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "✖ .env introuvable : lancez d'abord sudo bash deploy/install.sh"; exit 1; }

echo "▶ Sauvegarde de sécurité avant la mise à jour"
bash deploy/backup-now.sh

echo "▶ Construction de la nouvelle version"
docker compose build app

echo "▶ Redémarrage (les migrations de la base s'appliquent automatiquement)"
docker compose up -d
docker image prune -f >/dev/null

sleep 10
bash deploy/status.sh
