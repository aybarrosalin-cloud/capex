@echo off
title Trazabilidad FUNCAPEX
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  No se encontro Node.js.
  echo  Instala Node 22 o superior desde https://nodejs.org y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install --no-audit --no-fund
  echo.
)

echo Abriendo el sistema en el navegador...
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:3000"

node server.js

echo.
echo El servidor se detuvo.
pause
