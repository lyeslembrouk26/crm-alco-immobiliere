#!/bin/sh
# Sauvegarde automatique quotidienne (conteneur « backup ») :
#   - base PostgreSQL  → backups/crm-AAAA-MM-JJ.dump        (format pg_dump compressé)
#   - documents        → backups/documents-AAAA-MM-JJ.tar.gz (pièces justificatives, logos, visuels)
# Une sauvegarde par jour à partir de BACKUP_HOUR heures, conservée BACKUP_KEEP_DAYS jours.
set -u
umask 077
DIR=${BACKUP_DIR:-/backups}
DOCS=${UPLOADS_DIR:-/uploads}
HOUR=${BACKUP_HOUR:-2}
KEEP=${BACKUP_KEEP_DAYS:-14}
mkdir -p "$DIR"
echo "Sauvegardes quotidiennes à partir de ${HOUR} h, conservées ${KEEP} jours, dans le dossier backups/ du serveur"

run_backup() {
  day=$(date +%F)
  if pg_dump -Fc -f "$DIR/.crm-$day.dump.part"; then
    mv "$DIR/.crm-$day.dump.part" "$DIR/crm-$day.dump"
    echo "$(date '+%F %T') base sauvegardée : crm-$day.dump"
  else
    rm -f "$DIR/.crm-$day.dump.part"
    echo "$(date '+%F %T') ÉCHEC de la sauvegarde de la base (nouvel essai dans 10 min)"
    return 1
  fi
  if tar -czf "$DIR/.documents-$day.tar.gz.part" -C "$DOCS" .; then
    mv "$DIR/.documents-$day.tar.gz.part" "$DIR/documents-$day.tar.gz"
    echo "$(date '+%F %T') documents sauvegardés : documents-$day.tar.gz"
  else
    rm -f "$DIR/.documents-$day.tar.gz.part"
    echo "$(date '+%F %T') ÉCHEC de la sauvegarde des documents"
  fi
  find "$DIR" -maxdepth 1 \( -name 'crm-*.dump' -o -name 'documents-*.tar.gz' \) -mtime +"$KEEP" -exec rm -f {} \;
  {
    echo "Dernière sauvegarde automatique : $(date '+%d/%m/%Y %H:%M')"
    ls -lh "$DIR/crm-$day.dump" "$DIR/documents-$day.tar.gz" 2>/dev/null
  } > "$DIR/DERNIERE-SAUVEGARDE.txt"
}

while true; do
  day=$(date +%F)
  hour=$(date +%H)
  hour=${hour#0}
  if [ ! -f "$DIR/crm-$day.dump" ] && [ "$hour" -ge "$HOUR" ]; then
    run_backup || true
  fi
  [ -n "${BACKUP_ONCE:-}" ] && exit 0
  sleep 600
done
