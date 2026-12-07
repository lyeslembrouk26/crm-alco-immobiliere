@echo off
REM Ajoute les donnees de demonstration (3 residences, prospects, ventes...)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\local\demarrer.ps1" -Demo
