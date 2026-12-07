@echo off
REM Demarre le CRM sur ce PC : http://localhost:3000 (Docker Desktop requis)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\local\demarrer.ps1" %*
