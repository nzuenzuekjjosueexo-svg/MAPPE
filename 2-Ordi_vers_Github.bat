@echo off
cd /d "%~dp0"

echo Preparation des modifications locales...
git add .
git diff --cached --quiet
if %errorlevel% equ 0 (
    echo Aucune modification locale a envoyer.
    timeout /t 2 >nul
    exit /b 0
)

git commit -m "Update: %date% %time%"
if %errorlevel% neq 0 (
    echo.
    echo [ERREUR] Echec du commit.
    pause
    exit /b 1
)

echo Envoi vers GitHub...
git push origin main
if %errorlevel% neq 0 (
    echo.
    echo [ERREUR] Push refuse. Lancez d'abord le script GitHub vers Ordi.
    pause
    exit /b 1
)

echo Modifications envoyees sur GitHub.
timeout /t 2 >nul