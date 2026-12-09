@echo off
rem Sky-Transcript pour Windows : double-clique sur ce fichier.
chcp 65001 >nul
title Sky-Transcript
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js est introuvable. Installe-le depuis https://nodejs.org puis relance ce fichier. & pause & exit /b 1)
node server.js
pause
