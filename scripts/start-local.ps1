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

function Test-BackendReady {
    try {
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/categories' -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

$backendStarted = $false
if (-not (Test-BackendReady)) {
    $backendProcess = Start-Process -FilePath $php `
        -ArgumentList 'artisan', 'serve', '--host=127.0.0.1', '--port=8000' `
        -WorkingDirectory $backend -PassThru
    $backendStarted = $true
}

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-BackendReady) {
        $ready = $true
        break
    }
}

if (-not $ready) {
    if ($backendStarted -and $backendProcess) {
        Stop-Process -Id $backendProcess.Id -ErrorAction SilentlyContinue
    }
    throw "Laravel backend did not become ready on http://127.0.0.1:8000. Check the backend logs and that MySQL is running."
}

Start-Process -FilePath 'npm.cmd' `
    -ArgumentList 'run', 'dev' `
    -WorkingDirectory $root

Write-Host 'Laravel: http://127.0.0.1:8000'
Write-Host 'Next.js: http://localhost:3000'
