# Démarre le CRM sur ce PC (Docker Desktop requis) puis ouvre http://localhost:3000
param([switch]$Demo)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")

function Fail($msg) { Write-Host "`n[X] $msg" -ForegroundColor Red; Read-Host "Appuyez sur Entree pour fermer"; exit 1 }

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fail "Docker Desktop n'est pas installe : https://www.docker.com/products/docker-desktop/ (puis redemarrez le PC)."
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail "Docker Desktop n'est pas demarre. Ouvrez Docker Desktop, attendez 'Engine running', puis relancez." }

$envFile = ".env.local"
$first = -not (Test-Path $envFile)
if ($first) {
  $hex = { ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")) }
  $lines = @(
    "POSTGRES_PASSWORD=$((& $hex).Substring(0, 32))",
    "AUTH_SECRET=$(& $hex)",
    "CRON_SECRET=$(& $hex)",
    "SITE_API_KEY=$(& $hex)",
    "COMPANY_NAME=ALCO Immobilière",
    "COMPANY_LEGAL_NAME=ALCO AMLAK Promotion Immobilière",
    "APP_TIMEZONE=Africa/Algiers",
    "ADMIN_EMAIL=admin@crm.local",
    "ADMIN_PASSWORD=Admin2026!"
  )
  [IO.File]::WriteAllLines((Join-Path (Get-Location) $envFile), $lines, (New-Object Text.UTF8Encoding $false))
  Write-Host "Configuration creee (.env.local)."
}

Write-Host "`nConstruction et demarrage du CRM (5 a 10 minutes la premiere fois)..." -ForegroundColor Green
docker compose -f docker-compose.local.yml --env-file $envFile up -d --build
if ($LASTEXITCODE -ne 0) { Fail "Echec du demarrage. Detail : docker compose -f docker-compose.local.yml logs app" }

Write-Host "Attente de l'application" -NoNewline
$ok = $false
for ($i = 0; $i -lt 90; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://localhost:3000/api/health).StatusCode -eq 200) { $ok = $true; break } } catch {}
  Write-Host "." -NoNewline; Start-Sleep 2
}
Write-Host ""
if (-not $ok) { Fail "L'application ne repond pas. Detail : docker compose -f docker-compose.local.yml logs app" }

if ($Demo) {
  Write-Host "Chargement des donnees de demonstration..."
  docker compose -f docker-compose.local.yml --env-file $envFile exec -T app npm run --silent db:demo
}

Write-Host "`n[OK] CRM en ligne : http://localhost:3000" -ForegroundColor Green
if ($first) { Write-Host "     Identifiant : admin@crm.local   Mot de passe : Admin2026!  (a changer a la premiere connexion)" }
Start-Process "http://localhost:3000"
Read-Host "`nAppuyez sur Entree pour fermer cette fenetre (le CRM continue de tourner)"
