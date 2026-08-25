@echo off
chcp 65001 >nul 2>&1
setlocal

set "ROOT=%~dp0"
set "NGROK_URL=ozone-deflected-bagel.ngrok-free.dev"
set "PUBLIC_URL=https://%NGROK_URL%"

echo.
echo ========================================
echo   La Mappe - Mode en ligne ^(ngrok^)
echo ========================================
echo.
echo URL publique : %PUBLIC_URL%
echo.
echo Deux fenêtres vont s'ouvrir :
echo   1. Serveur La Mappe ^(port 3001^)
echo   2. Tunnel ngrok
echo.

if not exist "%ROOT%tools\ngrok.exe" (
    echo [Erreur] ngrok introuvable :
    echo   %ROOT%tools\ngrok.exe
    echo.
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [Erreur] Node.js n'est pas installé ou pas dans le PATH.
    echo.
    pause
    exit /b 1
)

netstat -ano | findstr ":3001" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo [Info] Le port 3001 est déjà utilisé — le serveur semble déjà lancé.
    echo Seul le tunnel ngrok sera démarré.
    echo.
) else (
    start "La Mappe - Serveur" cmd /k ""%ROOT%Lancer-La-Mappe.bat""
    timeout /t 2 /nobreak >nul
)

start "La Mappe - ngrok" cmd /k ""%ROOT%tools\ngrok.exe" http 3001 --url=%NGROK_URL%"

echo.
echo C'est parti !
echo.
echo Partagez cette adresse avec vos amis :
echo   %PUBLIC_URL%
echo.
echo Fermez les fenêtres « Serveur » et « ngrok » pour arrêter.
echo Les autres applications ^(Brook, etc.^) ne sont pas touchées.
echo.
pause

endlocal
