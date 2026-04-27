@echo off
title VentaFacil PRO - Servidor
color 0A
echo.
echo  ==========================================
echo   VentaFacil PRO - Iniciando servidor...
echo  ==========================================
echo.
cd /d "%~dp0"

:: Verificar si Node.js esta instalado
where node >nul 2>&1
if %errorlevel% neq 0 (
  color 0C
  echo  ERROR: Node.js no esta instalado.
  echo.
  echo  Descargalo en: https://nodejs.org
  echo  Instala la version LTS y vuelve a intentarlo.
  echo.
  pause
  exit /b
)

echo  Servidor iniciado correctamente.
echo.
echo  Abre Chrome y escribe la direccion que
echo  aparece abajo en NETWORK (la IP 192.168...)
echo.
echo  Ese link funciona en cualquier celular
echo  o tablet conectado al mismo WiFi.
echo.
echo  Presiona Ctrl+C para detener el servidor.
echo  ==========================================
echo.
npx serve . --no-clipboard
pause
