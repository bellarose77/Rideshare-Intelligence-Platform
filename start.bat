@echo off
REM ===================================================================
REM  Marketplace Pricing & ML  -  Windows launcher
REM
REM  Double-click this file to start the React dashboard. On the first
REM  run it installs npm dependencies (about a minute), then opens the
REM  dashboard in your default browser.
REM
REM  Requires Node.js 20+ : https://nodejs.org  (choose the LTS installer)
REM ===================================================================

setlocal EnableDelayedExpansion
title Marketplace Pricing and ML - dashboard
cd /d "%~dp0"

echo.
echo  ==============================================================
echo    Marketplace Pricing and ML  -  data science dashboard
echo  ==============================================================
echo.

REM ---- 1. Node present? ---------------------------------------------
where node >nul 2>nul
if errorlevel 1 goto NO_NODE

where npm >nul 2>nul
if errorlevel 1 goto NO_NPM

for /f "delims=" %%v in ('node --version') do set "NODE_VERSION=%%v"
echo  [1/3] Node.js !NODE_VERSION! found.

set "NODE_MAJOR=!NODE_VERSION:v=!"
for /f "tokens=1 delims=." %%a in ("!NODE_MAJOR!") do set "NODE_MAJOR=%%a"
if !NODE_MAJOR! LSS 20 (
    echo        NOTE: Vite 8 expects Node 20 or newer - you have !NODE_VERSION!.
    echo        It may still work, but upgrading is recommended.
)

REM ---- 2. dependencies ----------------------------------------------
if exist "dashboard\node_modules" goto HAVE_DEPS

echo  [2/3] First run - installing dependencies, please wait...
echo.
pushd dashboard
call npm install
set "NPM_EXIT=!errorlevel!"
popd
if not "!NPM_EXIT!"=="0" goto NPM_FAILED
echo.
echo        Dependencies installed.
goto RUN

:HAVE_DEPS
echo  [2/3] Dependencies already installed - skipping npm install.

REM ---- 3. run --------------------------------------------------------
:RUN
echo  [3/3] Starting the dev server. Your browser will open automatically.
echo.
echo        Leave this window open while you use the dashboard.
echo        Press Ctrl+C then Y to stop it.
echo.

pushd dashboard
call npm run dev -- --open
popd

echo.
echo  Dev server stopped.
pause
goto END

REM ---- error paths ---------------------------------------------------
:NO_NODE
echo  [X] Node.js was not found on your PATH.
echo.
echo      1. Install the LTS build from https://nodejs.org
echo      2. Close this window
echo      3. Open a NEW one and run start.bat again
echo.
pause
goto END

:NO_NPM
echo  [X] Node.js is installed but npm is not on your PATH.
echo      Re-run the Node.js installer and keep the default options,
echo      which include npm.
echo.
pause
goto END

:NPM_FAILED
echo.
echo  [X] npm install failed (exit code !NPM_EXIT!).
echo      Common causes: no internet connection, or a corporate proxy.
echo      For a proxy, run:  npm config set proxy http://your.proxy:port
echo.
pause
goto END

:END
endlocal
