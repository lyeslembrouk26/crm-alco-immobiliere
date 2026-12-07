@echo off
REM Arrete le CRM local (les donnees sont conservees)
cd /d "%~dp0"
docker compose -f docker-compose.local.yml --env-file .env.local stop
echo CRM arrete. Relancez DEMARRER-CRM-LOCAL.bat pour le redemarrer.
pause
