@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Stopping xianyu auto delivery project...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0project-prep\scripts\stop-local.ps1"
echo.
echo Project stopped.
pause
