#!/usr/bin/env bash
# Sauvegarde immédiate (base + documents) dans backups/ :   sudo bash deploy/backup-now.sh
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p backups
stamp=$(date +%F-%Hh%M)

docker compose exec -T db pg_dump -U crm -d crm -Fc > "backups/.manuel-$stamp.dump.part"
mv "backups/.manuel-$stamp.dump.part" "backups/manuel-$stamp.dump"

docker compose exec -T app tar -czf - -C /data/uploads . > "backups/.manuel-$stamp-documents.tar.gz.part"
mv "backups/.manuel-$stamp-documents.tar.gz.part" "backups/manuel-$stamp-documents.tar.gz"

echo "✓ Sauvegarde manuelle :"
du -h "backups/manuel-$stamp.dump" "backups/manuel-$stamp-documents.tar.gz" | sed 's/^/   /'
