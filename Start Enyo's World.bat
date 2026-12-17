@echo off
rem Double-click to start Enyo's World. Close this window to stop the server.
title Enyo's World
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

rem Open the browser a couple of seconds after the server starts.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & explorer http://enyosworld.localhost:3000"

node server.js
pause
