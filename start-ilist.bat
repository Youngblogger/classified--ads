@echo off
setlocal EnableExtensions
REM iList one-click local development startup: Next.js on 3000, Laravel on 8000.
REM Each server runs in its own cmd /k window, so errors stay visible there.
REM This script never stops processes that are already running.
title iList - Start Dev Servers

set "ROOT=%~dp0"
set "ROOT_NOSLASH=%ROOT:~0,-1%"
set "PHP_EXE=C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe"

echo iList development startup
echo Project: %ROOT_NOSLASH%
echo.

if exist "%ROOT%package.json" goto have_package_json
echo [ERROR] package.json not found in the project root:
echo         %ROOT%package.json
echo         Run this script from the iList project root, or restore package.json.
goto fail

:have_package_json
if exist "%ROOT%backend\artisan" goto have_artisan
echo [ERROR] backend\artisan not found:
echo         %ROOT%backend\artisan
echo         The Laravel backend is missing from the backend folder.
goto fail

:have_artisan
if exist "%PHP_EXE%" goto have_php
echo [WARN] Configured PHP not found: %PHP_EXE%
where php >nul 2>&1
if not errorlevel 1 goto php_from_path
echo [ERROR] PHP was not found - neither the configured Laragon PHP above
echo         nor a php executable on PATH. Install Laragon or add PHP to PATH,
echo         or edit PHP_EXE near the top of this file.
goto fail

:php_from_path
set "PHP_EXE=php"
echo [WARN] Falling back to php from PATH.

:have_php
where npm >nul 2>&1
if not errorlevel 1 goto have_npm
echo [ERROR] npm was not found on PATH. Install Node.js, then run this again.
goto fail

:have_npm
if exist "%ROOT%node_modules" goto have_node_modules
echo [ERROR] node_modules is missing. Run "npm install" in the project root once,
echo         then run this script again.
goto fail

:have_node_modules
echo PHP: %PHP_EXE%
echo.

call :port_in_use 8000
if errorlevel 1 goto backend_port_free
echo [SKIP] Port 8000 is already in use - backend looks already running.
netstat -ano -p TCP | findstr /C:"LISTENING" | findstr /C:":8000 "
echo       Not starting a duplicate and not stopping the existing process.
echo       If that is a different app, stop it yourself and re-run this script.
goto backend_done

:backend_port_free
echo [1/2] Starting Laravel backend on http://127.0.0.1:8000 ...
start "iList Backend" /D "%ROOT%backend" cmd.exe /k ""%PHP_EXE%" artisan serve --host=127.0.0.1 --port=8000"
echo       Started in its own window: iList Backend

:backend_done
call :port_in_use 3000
if errorlevel 1 goto frontend_port_free
echo [SKIP] Port 3000 is already in use - frontend looks already running.
netstat -ano -p TCP | findstr /C:"LISTENING" | findstr /C:":3000 "
echo       Not starting a duplicate and not stopping the existing process.
echo       If that is a different app, stop it yourself and re-run this script.
goto frontend_done

:frontend_port_free
echo [2/2] Starting Next.js frontend on http://localhost:3000 ...
start "iList Frontend" /D "%ROOT_NOSLASH%" cmd.exe /k "npm run dev"
echo       Started in its own window: iList Frontend

:frontend_done
echo.
echo ============================================================
echo  Backend:  http://127.0.0.1:8000   window: iList Backend
echo  Frontend: http://localhost:3000   window: iList Frontend
echo ============================================================
echo To stop a server, close its window - or press Ctrl+C inside it.
echo This launcher window can be closed any time; servers keep running.
echo Note: database-backed pages need MySQL running - start it in Laragon
echo       if the backend reports database connection errors.
echo.
pause
exit /b 0

:fail
echo.
pause
exit /b 1

:port_in_use
netstat -ano -p TCP | findstr /C:"LISTENING" | findstr /C:":%~1 " >nul 2>&1
exit /b %ERRORLEVEL%
