@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Checking xianyu auto delivery project status...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0project-prep\scripts\status-local.ps1"
echo.
pause
