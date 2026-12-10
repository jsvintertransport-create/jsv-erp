@echo off
setlocal enabledelayedexpansion

REM JSV ERP - Express Automated DBF Sync Runner (All 5 Read-Only Agents)
REM Reads settings from express-bridge\.env.sync (not tracked by Git)

set "SCRIPT_DIR=%~dp0"
set "ENV_FILE=%SCRIPT_DIR%.env.sync"
set "LOG_DIR=%LOCALAPPDATA%\JSV-Express-Sync"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%" >nul 2>&1
set "LOG_FILE=%LOG_DIR%\sync.log"

REM Locate node.exe reliably even under Windows Task Scheduler (non-interactive)
set "NODE_BIN=node"
where node >nul 2>&1
if errorlevel 1 (
  if exist "%APPDATA%\fnm\node-versions\v24.21.0\installation\node.exe" (
    set "NODE_BIN=%APPDATA%\fnm\node-versions\v24.21.0\installation\node.exe"
  ) else if exist "%ProgramFiles%\nodejs\node.exe" (
    set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"
  )
)

if exist "%ENV_FILE%" (
  for /f "usebackq tokens=1,* delims==" %%A in ("%ENV_FILE%") do (
    set "LINE=%%A"
    if not "!LINE!"=="" if not "!LINE:~0,1!"=="#" (
      set "%%A=%%B"
    )
  )
)

if "%EXPRESS_DATA_DIR%"=="" set "EXPRESS_DATA_DIR=\\JSV-ACC\ExpressI\JSVINTER"
set "MODE_FLAG="
if /I "%~1"=="--dry-run" set "MODE_FLAG=--dry-run"

if "%MODE_FLAG%"=="" (
  if "%JSV_CLOUD_URL%"=="" (
    echo [ERROR] JSV_CLOUD_URL is not set. Create %ENV_FILE% first.
    exit /b 1
  )
  if "%SYNC_API_KEY%"=="" (
    echo [ERROR] SYNC_API_KEY is not set. Create %ENV_FILE% first.
    exit /b 1
  )
)

echo ============================================================
echo [%DATE% %TIME%] JSV Express Sync Start (%MODE_FLAG% live=%EXPRESS_DATA_DIR%)
echo ============================================================
echo [%DATE% %TIME%] JSV Express Sync Start (%MODE_FLAG%) > "%LOG_FILE%"

"%NODE_BIN%" "%SCRIPT_DIR%sync_armas_readonly.js" %MODE_FLAG% >> "%LOG_FILE%" 2>&1
if errorlevel 1 echo [WARN] sync_armas_readonly exited with %errorlevel%

"%NODE_BIN%" "%SCRIPT_DIR%sync_artrn_ar_readonly.js" %MODE_FLAG% >> "%LOG_FILE%" 2>&1
if errorlevel 1 echo [WARN] sync_artrn_ar_readonly exited with %errorlevel%

"%NODE_BIN%" "%SCRIPT_DIR%sync_ims_poprn_readonly.js" %MODE_FLAG% >> "%LOG_FILE%" 2>&1
if errorlevel 1 echo [WARN] sync_ims_poprn_readonly exited with %errorlevel%

"%NODE_BIN%" "%SCRIPT_DIR%sync_ims_stmas_ap_readonly.js" %MODE_FLAG% >> "%LOG_FILE%" 2>&1
if errorlevel 1 echo [WARN] sync_ims_stmas_ap_readonly exited with %errorlevel%

"%NODE_BIN%" "%SCRIPT_DIR%sync_cost_sttrn_artrn_readonly.js" %MODE_FLAG% >> "%LOG_FILE%" 2>&1
if errorlevel 1 echo [WARN] sync_cost_sttrn_artrn_readonly exited with %errorlevel%

type "%LOG_FILE%"
echo [%DATE% %TIME%] JSV Express Sync Finished.
exit /b 0
