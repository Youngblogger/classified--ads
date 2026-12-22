$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$backend = Join-Path $root 'backend'
$php = 'C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe'

if (-not (Test-Path $php)) {
    throw "PHP executable not found at $php"
}

$env:DB_CONNECTION = 'mysql'
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '3306'
$env:DB_DATABASE = 'ilist_local'
$env:DB_USERNAME = 'root'
$env:DB_PASSWORD = ''
$env:APP_URL = 'http://127.0.0.1:8000'
$env:FRONTEND_URL = 'http://localhost:3000'
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8000/api'
$env:NEXT_PUBLIC_APP_URL = 'http://localhost:3000'

Start-Process -FilePath $php `
    -ArgumentList 'artisan', 'serve', '--host=127.0.0.1', '--port=8000' `
    -WorkingDirectory $backend

Start-Process -FilePath 'npm.cmd' `
    -ArgumentList 'run', 'dev' `
    -WorkingDirectory $root

Write-Host 'Laravel: http://127.0.0.1:8000'
Write-Host 'Next.js: http://localhost:3000'
