#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Installation du CRM sur un serveur Ubuntu Server 22.04 / 24.04 LTS.
# À lancer depuis le dossier du projet :   sudo bash deploy/install.sh
#
# 1. installe Docker            2. ouvre le pare-feu (SSH, 80, 443 uniquement)
# 3. génère .env (secrets aléatoires, mot de passe administrateur provisoire)
# 4. vérifie l'IP publique et le DNS    5. construit et démarre le CRM
# Relançable sans risque : un .env existant est conservé.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1;32m▶ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
envget() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- | tr -d '"'; }

[ "$(id -u)" -eq 0 ] || die "Lancez ce script en administrateur : sudo bash deploy/install.sh"
[ -f docker-compose.yml ] || die "docker-compose.yml introuvable : lancez le script depuis le dossier du CRM."

step "1/5 — Docker"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq
  if ! apt-get install -y -qq docker.io docker-compose-v2; then
    warn "Paquets Ubuntu indisponibles : installation via get.docker.com"
    curl -fsSL https://get.docker.com | sh
  fi
fi
if ! docker compose version >/dev/null 2>&1; then
  apt-get install -y -qq docker-compose-v2 || apt-get install -y -qq docker-compose-plugin || die "Impossible d'installer « docker compose »."
fi
systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version

step "2/5 — Pare-feu : SSH, HTTP et HTTPS uniquement"
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
  ufw status | sed 's/^/   /'
else
  warn "ufw absent : vérifiez que seuls les ports 22, 80 et 443 sont accessibles."
fi

step "3/5 — Configuration (.env)"
created=0
admin_email="" admin_pass=""
if [ -f .env ]; then
  echo "   .env déjà présent : conservé tel quel."
else
  read -rp "   Adresse du CRM (ex. crm.alcoimmobiliere.com) : " domain
  domain=${domain#http://}; domain=${domain#https://}; domain=${domain%%/*}
  domain=$(printf '%s' "$domain" | tr '[:upper:]' '[:lower:]')
  [[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "Adresse invalide : « $domain »"
  read -rp "   Email de l'administrateur du CRM : " admin_email
  admin_email=$(printf '%s' "$admin_email" | tr '[:upper:]' '[:lower:]')
  [[ "$admin_email" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "Email invalide : « $admin_email »"
  read -rp "   Nom commercial de la société [ALCO Immobilière] : " company
  company=${company:-ALCO Immobilière}
  admin_pass="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-12)7"
  umask 077
  cat > .env <<ENV
# Généré par deploy/install.sh le $(date '+%d/%m/%Y %H:%M') — voir deploy/env.production.example
CRM_DOMAIN=$domain
ACME_EMAIL=$admin_email
POSTGRES_PASSWORD=$(openssl rand -hex 24)
AUTH_SECRET=$(openssl rand -hex 32)
CRON_SECRET=$(openssl rand -hex 32)
SITE_API_KEY=$(openssl rand -hex 32)
COMPANY_NAME="$company"
COMPANY_LEGAL_NAME="$company"
APP_TIMEZONE=Africa/Algiers
ADMIN_EMAIL=$admin_email
ADMIN_PASSWORD=$admin_pass
BACKUP_HOUR=2
BACKUP_KEEP_DAYS=14
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
ENV
  chmod 600 .env
  created=1
  echo "   ✓ .env créé (secrets aléatoires, lisible par root uniquement)"
fi
domain=$(envget CRM_DOMAIN)

step "4/5 — Vérifications réseau"
public_ip=$(curl -fsS --max-time 6 https://api.ipify.org 2>/dev/null || true)
dns_ip=$(getent ahostsv4 "$domain" 2>/dev/null | awk 'NR==1 {print $1}' || true)
local_ip=$(hostname -I 2>/dev/null | awk '{print $1}' || true)
[ -n "$local_ip" ] || local_ip="l’IP locale de ce serveur"
echo "   IP publique de la connexion : ${public_ip:-inconnue}"
echo "   $domain pointe vers : ${dns_ip:-aucune adresse}"
if [ -z "$dns_ip" ]; then
  warn "Créez l'enregistrement DNS « A » $domain → ${public_ip:-votre IP fixe}. Le certificat HTTPS sera obtenu automatiquement dès qu'il sera actif."
elif [ -n "$public_ip" ] && [ "$public_ip" != "$dns_ip" ]; then
  warn "Le DNS ($dns_ip) ne correspond pas à l'IP publique ($public_ip) : corrigez l'enregistrement A."
fi
echo "   Sur la box / le routeur : redirigez les ports TCP 80 et 443 vers $local_ip."

step "5/5 — Construction et démarrage (5 à 15 minutes la première fois)"
mkdir -p backups
chmod 700 backups
docker compose up -d --build

printf '%s' "   Démarrage de l'application "
ready=0
for _ in $(seq 1 60); do
  if docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    ready=1; break
  fi
  printf '.'; sleep 5
done
echo
[ "$ready" = 1 ] || die "L'application ne répond pas. Consultez : sudo docker compose logs app"

printf '\n\033[1;32m✓ CRM installé et démarré\033[0m\n'
echo "   Adresse         : https://$domain"
if [ "$created" = 1 ]; then
  echo "   Identifiant     : $admin_email"
  echo "   Mot de passe    : $admin_pass   (provisoire : à remplacer à la première connexion)"
fi
echo "   Étapes suivantes: Paramètres (société, logos) → Programmes & lots → Utilisateurs (un compte par personne)"
echo "   État du serveur : sudo bash deploy/status.sh"
