@echo off
rem Opens the site from this folder in the browser through a small local web server
rem (opened from disk, file://, the page cannot load data/). Close this window to stop the server.
rem Needs Node.js (npx http-server, downloaded on the first run) or Python.
cd /d "%~dp0"
set PORT=8080
where npx >nul 2>nul
if not errorlevel 1 (
  echo The site: http://127.0.0.1:%PORT%/   ^(close this window to stop^)
  call npx --yes http-server -c-1 -a 127.0.0.1 -p %PORT% -o /
  goto :end
)
where python >nul 2>nul
if not errorlevel 1 (
  echo The site: http://127.0.0.1:%PORT%/   ^(close this window to stop^)
  start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:%PORT%/"
  python -m http.server %PORT% --bind 127.0.0.1
  goto :end
)
echo Neither Node.js nor Python was found. Install Node.js: https://nodejs.org
:end
pause
