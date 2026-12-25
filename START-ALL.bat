@echo off
setlocal EnableExtensions
title iList - Starting Servers...

set "PHP_EXE=C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe"
if not exist "%PHP_EXE%" set "PHP_EXE=php"
where %PHP_EXE% >nul 2>nul
if errorlevel 1 (
  echo [ERROR] PHP was not found.
  echo Set PHP_EXE at the top of this script to your PHP executable.
  pause
  exit /b 1
)

call :check_backend
if not errorlevel 1 goto backend_ready

echo [1/3] Starting Laravel backend...
cd /d "%~dp0backend"
start "iList-Backend" cmd /k "title iList Backend && %PHP_EXE% artisan serve --host=0.0.0.0 --port=8000"

set /a TRIES=0
:wait_backend
timeout /t 2 /nobreak >nul
set /a TRIES+=1
call :check_backend
if not errorlevel 1 goto backend_ready
call :php_running
if not errorlevel 1 goto wait_backend
if %TRIES% geq 60 goto backend_failed
start "iList-Backend" cmd /k "title iList Backend && %PHP_EXE% artisan serve --host=0.0.0.0 --port=8000"
goto wait_backend

:backend_failed
echo.
echo [ERROR] The backend did not start on port 8000.
echo Check the iList-Backend window for the PHP/Laravel error.
echo If MySQL is stopped, start it and run this script again.
pause
exit /b 1

:backend_ready
call :check_frontend
if not errorlevel 1 goto frontend_ready

echo [2/3] Starting Next.js frontend...
cd /d "%~dp0"
start "iList-Frontend" cmd /k "title iList Frontend && npm run dev"

:frontend_ready
echo.
echo  Backend:  http://localhost:8000
echo  Frontend: http://localhost:3000
echo  Admin:    admin@ilist.com / admin123
echo.
echo Close this window to exit.
pause
exit /b 0

:check_backend
curl.exe -s -o nul --max-time 2 http://127.0.0.1:8000/api/categories
exit /b %ERRORLEVEL%

:check_frontend
curl.exe -s -o nul --max-time 2 http://localhost:3000/
exit /b %ERRORLEVEL%

:php_running
tasklist /fi "imagename eq php.exe" 2>nul | find /i "php.exe" >nul
exit /b %ERRORLEVEL%