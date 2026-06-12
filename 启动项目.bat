@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting xianyu auto delivery project...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0project-prep\scripts\start-local.ps1"
echo.
echo Opening buyer page...
start "" "http://127.0.0.1:5173/"
echo.
echo Project started.
echo Buyer:  http://127.0.0.1:5173/
echo Admin:  http://127.0.0.1:5173/admin
echo Health: http://127.0.0.1:3001/health
echo.
pause
