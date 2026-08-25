@echo off
chcp 65001 >nul 2>&1
setlocal EnableDelayedExpansion

cd /d "%~dp0server"
if errorlevel 1 (
    echo.
    echo [Erreur] Impossible d'accéder au dossier serveur.
    echo.
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo.
    echo [Erreur] Node.js n'est pas installé ou pas dans le PATH.
    echo Installez Node.js depuis https://nodejs.org puis relancez ce fichier.
    echo.
    pause
    exit /b 1
)

netstat -ano | findstr ":3001" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo.
    echo [Attention] Le port 3001 est déjà utilisé.
    echo Le serveur La Mappe est peut-être déjà en cours d'exécution.
    echo Fermez la fenêtre du serveur existante, ou arrêtez le processus
    echo qui occupe le port 3001, puis relancez.
    echo.
    pause
    exit /b 1
)

if not exist "dist\index.js" (
    echo.
    echo Compilation initiale du serveur ^(dist\index.js introuvable^)...
    echo.
    call npm run build
    if errorlevel 1 (
        echo.
        echo [Erreur] La compilation a échoué.
        echo.
        pause
        exit /b 1
    )
    echo.
)

echo.
echo ========================================
echo   La Mappe - Serveur local ^(port 3001^)
echo ========================================
echo.
echo Démarrage... ^(Ctrl+C pour arrêter^)
echo.

node dist/index.js
set EXIT_CODE=!ERRORLEVEL!

if !EXIT_CODE! neq 0 (
    echo.
    echo [Erreur] Le serveur s'est arrêté ^(code !EXIT_CODE!^).
    echo Si le message ci-dessus mentionne EADDRINUSE, le port 3001
    echo est déjà occupé — le serveur tourne peut-être déjà.
    echo.
    pause
)

endlocal
