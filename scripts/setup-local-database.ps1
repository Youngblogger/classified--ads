$ErrorActionPreference = 'Stop'

$mysql = 'C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe'
$php = 'C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe'
$backend = Join-Path $PSScriptRoot '..\backend'

if (-not (Test-Path $mysql)) {
    throw "MySQL executable not found at $mysql"
}
if (-not (Test-Path $php)) {
    throw "PHP executable not found at $php"
}

& $mysql --protocol=tcp -h 127.0.0.1 -P 3306 -u root -e "CREATE DATABASE IF NOT EXISTS ilist_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to create or connect to ilist_local.'
}

Push-Location $backend
try {
    $env:DB_CONNECTION = 'mysql'
    $env:DB_HOST = '127.0.0.1'
    $env:DB_PORT = '3306'
    $env:DB_DATABASE = 'ilist_local'
    $env:DB_USERNAME = 'root'
    $env:DB_PASSWORD = ''

    & $php artisan migrate --force
    if ($LASTEXITCODE -ne 0) {
        throw 'Laravel migrations failed.'
    }

    & $php artisan migrate:status
} finally {
    Pop-Location
}
