@echo off
REM ===================================================================
REM  Marketplace Pricing & ML  -  build a shareable copy (Windows)
REM
REM  Produces two things:
REM    dashboard\dist\          a normal static site - host it anywhere
REM    dashboard\dist-single\   ONE self-contained .html file you can
REM                             email, or open straight from disk
REM ===================================================================

setlocal EnableDelayedExpansion
title Marketplace Pricing and ML - build
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo  [X] Node.js was not found. Install the LTS build from https://nodejs.org
    echo.
    pause
    endlocal
    exit /b 1
)

if not exist "dashboard\node_modules" (
    echo  Installing dependencies first...
    pushd dashboard
    call npm install
    popd
)

pushd dashboard
echo.
echo  Building the static site...
call npm run build
echo.
echo  Building the single-file version...
call npm run build:single
popd

echo.
echo  Done.
echo    Static site      : %~dp0dashboard\dist\index.html
echo    Single HTML file : %~dp0dashboard\dist-single\index.html
echo.
pause
endlocal
