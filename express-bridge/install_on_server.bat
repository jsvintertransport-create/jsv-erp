@echo off
REM JSV ERP - One-click installer for Express Sync on the Express host PC (JSV-ACC)
REM Double-click this file. It will ask for Administrator permission.

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Requesting Administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_on_server.ps1"
echo.
pause
