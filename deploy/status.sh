#!/usr/bin/env bash
# État du CRM : services, santé, certificat HTTPS, sauvegardes, disque :   sudo bash deploy/status.sh
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
domain=$(grep -E '^CRM_DOMAIN=' .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"')

echo "── Services"
docker compose ps --format 'table {{.Service}}\t{{.Status}}'

echo; echo "── Application"
if ! docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.text()).then(t=>console.log('   ' + t)).catch(()=>process.exit(1))"; then
  echo "   ✖ l'application ne répond pas → sudo docker compose logs --tail 50 app"
fi

echo; echo "── Certificat HTTPS ($domain)"
expiry=$(echo | timeout 8 openssl s_client -servername "$domain" -connect 127.0.0.1:443 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
if [ -n "$expiry" ]; then
  echo "   valide jusqu'au $expiry (renouvellement automatique)"
else
  echo "   ✖ pas de certificat pour l'instant (DNS ? ports 80/443 ?) → sudo docker compose logs --tail 50 caddy"
fi

echo; echo "── Sauvegardes (dossier backups/)"
if [ -f backups/DERNIERE-SAUVEGARDE.txt ]; then sed 's/^/   /' backups/DERNIERE-SAUVEGARDE.txt; else echo "   pas encore de sauvegarde automatique (la première a lieu à partir de 2 h)"; fi
echo "   Dernières sauvegardes :"
find backups -maxdepth 1 -type f \( -name '*.dump' -o -name '*.tar.gz' \) -printf '%T@ %f\n' 2>/dev/null | sort -rn | head -n 6 | cut -d' ' -f2- | sed 's/^/     /'

echo; echo "── Disque"
df -h / | sed 's/^/   /'
