#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet("bolt", "aggregator")]
    [string]$Target = "bolt",
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [string]$TokenFile,
    [switch]$Quick,
    [switch]$SaveToken
)

$ErrorActionPreference = "Stop"
$SecretsDir = Join-Path $DataDir "secrets"
if ([string]::IsNullOrWhiteSpace($TokenFile)) {
    $TokenFile = Join-Path $SecretsDir "cloudflare.token"
}

if ($SaveToken) {
    New-Item -ItemType Directory -Force -Path $SecretsDir | Out-Null
    $currentPrincipal = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $SecretsDir /inheritance:r /grant:r "${currentPrincipal}:(OI)(CI)F" "SYSTEM:(OI)(CI)F" | Out-Null

    $sec = Read-Host "Paste Cloudflare Tunnel Token (input hidden)" -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim()
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    if ([string]::IsNullOrWhiteSpace($plain)) {
        throw "Empty token aborted."
    }
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($TokenFile, "$plain`n", $utf8NoBom)
    & icacls $TokenFile /inheritance:r /grant:r "${currentPrincipal}:F" "SYSTEM:F" | Out-Null
    $plain = $null
    Write-Host "[OK] Saved Cloudflare Tunnel token safely to $TokenFile" -ForegroundColor Green
    return
}

$cfExe = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cfExe) {
    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} "cloudflared\cloudflared.exe"),
        (Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe"),
        (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\cloudflared.exe")
    )
    $cfExe = $candidates | Where-Object { -not [string]::IsNullOrWhiteSpace($_) -and (Test-Path $_) } | Select-Object -First 1
}
if (-not $cfExe) {
    Write-Host "cloudflared is not installed yet." -ForegroundColor Yellow
    Write-Host "Install it with:" -ForegroundColor Cyan
    Write-Host "  winget install --id Cloudflare.cloudflared -e"
    exit 1
}

$port = if ($Target -eq "aggregator") { 8080 } else { 8090 }
$localUrl = "http://127.0.0.1:$port"

if ((-not $Quick) -and (Test-Path $TokenFile)) {
    $token = (Get-Content -Raw $TokenFile).Trim()
    if (-not [string]::IsNullOrWhiteSpace($token)) {
        Write-Host "Starting Named Cloudflare Tunnel using $TokenFile (Ctrl+C to stop)..." -ForegroundColor Green
        [System.Environment]::SetEnvironmentVariable("TUNNEL_TOKEN", $token, "Process")
        $token = $null
        & $cfExe tunnel run
        return
    }
}

Write-Host "Starting Quick TryCloudflare Tunnel -> $localUrl" -ForegroundColor Cyan
Write-Host "Watch for the https://<random>.trycloudflare.com URL below and use wss://<random>.trycloudflare.com/v1/bolt/ws in Bolt Streams." -ForegroundColor Yellow
& $cfExe tunnel --url $localUrl
