#!/bin/sh
# Tâches planifiées du CRM, toutes les 15 minutes : expiration des options, rappels,
# alertes de premier contact (SLA), relances d'appels de fonds, notifications…
CRM_URL=${CRM_URL:-http://app:3000}
INTERVAL=${CRON_INTERVAL:-900}

sleep "${CRON_DELAY:-60}"
while true; do
  if wget -q -O /dev/null "$CRM_URL/api/cron?key=$CRON_SECRET"; then
    echo "$(date '+%F %T') tâches planifiées : OK"
  else
    echo "$(date '+%F %T') tâches planifiées : échec (application en cours de démarrage ?)"
  fi
  [ -n "${CRON_ONCE:-}" ] && exit 0
  sleep "$INTERVAL"
done
