#!/usr/bin/env bash
# Copie des sauvegardes HORS du serveur (disque externe, NAS d'un autre local…) :
#   sudo bash deploy/backup-copy.sh /media/disque-sauvegarde
# À faire au moins une fois par semaine ; rangez le disque dans un autre lieu, sous clé.
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:-}
if [ -z "$dest" ] || [ ! -d "$dest" ]; then
  echo "Usage : sudo bash deploy/backup-copy.sh /chemin/du/disque-monté   (ex. /media/sauvegarde)"
  exit 1
fi
target="$dest/crm-sauvegardes"
mkdir -p "$target"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --exclude '.*' backups/ "$target/"
else
  find backups -maxdepth 1 -type f ! -name '.*' -exec cp -p -u {} "$target/" \;
fi
sync
echo "✓ Sauvegardes copiées dans $target ($(du -sh "$target" | cut -f1))"
