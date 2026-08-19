@echo off
REM ===================================================================
REM  Marketplace Pricing & ML  -  Windows launcher
REM
REM  Double-click this file. It starts BOTH halves of the app:
REM
REM    1. the Python engine (FastAPI, port 8000) - runs the simulations
REM       and the models, and streams progress to the browser
REM    2. the React dashboard (Vite, port 5173) - draws it
REM
REM  The engine opens in its own window. Leave both windows open while
REM  you use the dashboard.
REM
REM  Requires:  Node.js 20+   https://nodejs.org        (LTS installer)
REM             Python 3.10+  https://www.python.org    (tick "Add to PATH")
REM
REM  Without Python the dashboard still runs - the Live pipeline page
REM  will say the engine is offline, and every other page works exactly
REM  as before.
REM ===================================================================

setlocal EnableDelayedExpansion
title Marketplace Pricing and ML - launcher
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
echo  [1/5] Node.js !NODE_VERSION! found.

set "NODE_MAJOR=!NODE_VERSION:v=!"
for /f "tokens=1 delims=." %%a in ("!NODE_MAJOR!") do set "NODE_MAJOR=%%a"
if !NODE_MAJOR! LSS 20 (
    echo        NOTE: Vite 8 expects Node 20 or newer - you have !NODE_VERSION!.
    echo        It may still work, but upgrading is recommended.
)

REM ---- 2. Python present? -------------------------------------------
set "PYCMD="
py -3 --version >nul 2>nul
if not errorlevel 1 set "PYCMD=py -3"
if not defined PYCMD (
    python --version >nul 2>nul
    if not errorlevel 1 set "PYCMD=python"
)

if defined PYCMD goto HAVE_PYTHON

echo  [2/5] Python was NOT found - starting the dashboard only.
echo        The Live pipeline page will show "engine offline".
echo        Install Python 3.10+ from https://www.python.org and tick
echo        "Add python.exe to PATH", then run start.bat again.
echo.
set "SKIP_ENGINE=1"
goto NODE_DEPS

:HAVE_PYTHON

for /f "delims=" %%v in ('!PYCMD! --version') do set "PY_VERSION=%%v"
echo  [2/5] !PY_VERSION! found.

REM ---- 3. Python environment ----------------------------------------
if exist ".venv\Scripts\python.exe" goto HAVE_VENV

echo  [3/5] First run - creating a Python environment in .venv ...
!PYCMD! -m venv .venv
if errorlevel 1 goto VENV_FAILED

echo        Installing the engine's packages. This takes a few minutes
echo        the first time - numpy, pandas, scikit-learn and lightgbm
echo        are large. Later runs skip this step entirely.
echo.
".venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
".venv\Scripts\python.exe" -m pip install -r server\requirements.txt
if errorlevel 1 goto PIP_FAILED
echo.
echo        Engine packages installed.
goto START_ENGINE

:HAVE_VENV
echo  [3/5] Python environment already set up - skipping install.

REM ---- 4. start the engine in its own window ------------------------
:START_ENGINE
echo  [4/5] Starting the Python engine on http://127.0.0.1:8000 ...
start "Marketplace engine (leave open)" /D "%~dp0server" cmd /k ""%~dp0.venv\Scripts\python.exe" -m uvicorn app:app --host 127.0.0.1 --port 8000"

REM give uvicorn a moment so the first page load finds it awake
timeout /t 4 /nobreak >nul

REM ---- 5. node dependencies ------------------------------------------
:NODE_DEPS
if exist "dashboard\node_modules" goto HAVE_DEPS

echo  [5/5] Installing dashboard dependencies, please wait...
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
echo  [5/5] Dashboard dependencies already installed.

:RUN
echo.
echo  Starting the dashboard. Your browser will open automatically.
echo.
if defined SKIP_ENGINE (
    echo        Engine: NOT RUNNING - install Python to enable the live page.
) else (
    echo        Engine: running in the other window titled
    echo                "Marketplace engine (leave open)".
)
echo        Leave this window open while you use the dashboard.
echo        Press Ctrl+C then Y to stop it.
echo.

pushd dashboard
call npm run dev -- --open
popd

echo.
echo  Dashboard stopped. You can close the engine window too.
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

:VENV_FAILED
echo.
echo  [X] Could not create the Python environment.
echo      On some corporate machines the "venv" module is disabled.
echo      You can install the packages globally instead:
echo.
echo          pip install -r server\requirements.txt
echo          cd server
echo          python -m uvicorn app:app --port 8000
echo.
pause
goto END

:PIP_FAILED
echo.
echo  [X] Installing the Python packages failed.
echo      Common causes: no internet connection, or a corporate proxy.
echo      For a proxy, set HTTPS_PROXY before running this file:
echo.
echo          set HTTPS_PROXY=http://your.proxy:port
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
