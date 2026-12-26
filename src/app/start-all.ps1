param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$NoPause
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backendDir = Join-Path $root 'backend'
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Get-ListeningProcess {
    param([int]$Port)
    $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($connection) {
        return $connection.OwningProcess
    }
    return $null
}

function Test-Http {
    param([string]$Url)
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
        return $true
    } catch {
        if ($_.Exception.Response) {
            return $true
        }
        return $false
    }
}

function Wait-For {
    param(
        [string]$Url,
        [int]$TimeoutSeconds,
        [string]$Name
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Http -Url $Url) {
            return $true
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Host "[ERROR] $Name did not become ready at $Url within $TimeoutSeconds seconds." -ForegroundColor Red
    return $false
}

function Show-LogTail {
    param([string]$Path, [int]$Lines = 20)
    if (Test-Path $Path) {
        Write-Host "--- last $Lines lines of $Path ---"
        Get-Content $Path -Tail $Lines
    }
}

$php = $null
foreach ($candidate in @(
        'C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe',
        'php'
    )) {
    if ($candidate -eq 'php') {
        $command = Get-Command php -ErrorAction SilentlyContinue
        if ($command) {
            $php = $command.Source
            break
        }
    } elseif (Test-Path $candidate) {
        $php = $candidate
        break
    }
}

if (-not $php) {
    Write-Host '[ERROR] PHP was not found. Install PHP or update the path in this script.' -ForegroundColor Red
    exit 1
}

Write-Host "PHP: $php"
Write-Host ''

if (-not $BackendOnly) {
    if (-not (Get-ListeningProcess -Port 8000)) {
        Write-Host '[1/2] Starting Laravel backend on http://127.0.0.1:8000 ...'
        $backendProcess = Start-Process -FilePath $php `
            -ArgumentList 'artisan', 'serve', '--host=127.0.0.1', '--port=8000' `
            -WorkingDirectory $backendDir `
            -PassThru `
            -RedirectStandardOutput (Join-Path $logDir 'backend.out.log') `
            -RedirectStandardError (Join-Path $logDir 'backend.err.log')

        if (-not (Wait-For -Url 'http://127.0.0.1:8000/' -TimeoutSeconds 30 -Name 'Backend')) {
            Show-LogTail -Path (Join-Path $logDir 'backend.err.log')
            exit 1
        }
        Write-Host '      Backend is ready.'
    } else {
        Write-Host '[1/2] Backend already running on port 8000.'
    }
}

if (-not $FrontendOnly) {
    if (-not (Get-ListeningProcess -Port 3000)) {
        Write-Host '[2/2] Starting Next.js frontend on http://localhost:3000 ...'
        $frontendProcess = Start-Process -FilePath 'npm.cmd' `
            -ArgumentList 'run', 'dev' `
            -WorkingDirectory $root `
            -PassThru `
            -RedirectStandardOutput (Join-Path $logDir 'frontend.out.log') `
            -RedirectStandardError (Join-Path $logDir 'frontend.err.log')

        if (-not (Wait-For -Url 'http://localhost:3000/' -TimeoutSeconds 90 -Name 'Frontend')) {
            Show-LogTail -Path (Join-Path $logDir 'frontend.err.log')
            exit 1
        }
        Write-Host '      Frontend is ready.'
    } else {
        Write-Host '[2/2] Frontend already running on port 3000.'
    }
}

Write-Host ''
Write-Host 'Backend:  http://127.0.0.1:8000'
Write-Host 'Frontend: http://localhost:3000'
Write-Host "Logs:     $logDir"
Write-Host ''

if (-not $NoPause) {
    Read-Host 'Press Enter to close this window (servers keep running)'
}