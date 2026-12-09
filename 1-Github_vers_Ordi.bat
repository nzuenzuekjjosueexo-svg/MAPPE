@echo off
cd /d "%~dp0"

echo Recuperation des modifications depuis GitHub...
git pull --rebase origin main
if %errorlevel% neq 0 (
    echo.
    echo [ERREUR] Impossible de recuperer les changements (conflit ou erreur reseau).
    pause
    exit /b 1
)

echo Mise a jour depuis GitHub terminee.
timeout /t 2 >nul