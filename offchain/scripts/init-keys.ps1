#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [string]$ChainId = "gnoland-1",
    [string]$OracleRealm = "gno.land/r/nym-astro000/astrooracle/oracle_v2",
    [string]$OracleV3Realm = "gno.land/r/nym-astro000/astrooracle/oracle_v3",
    [string]$BoltRealm = "gno.land/r/nym-astro000/astrooracle/bolt_v2",
    [string]$GnoRpc = "https://rpc.gno.land:443",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$ScriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OffchainDir = Split-Path -Parent $ScriptsDir
$BinDir = Join-Path $OffchainDir "bin"
$SignerExe = Join-Path $BinDir "astro-signer.exe"

if (-not (Test-Path $SignerExe)) {
    & (Join-Path $ScriptsDir "build-offchain.ps1")
}

$SecretsDir = Join-Path $DataDir "secrets"
$LogsDir = Join-Path $DataDir "logs"
New-Item -ItemType Directory -Force -Path $SecretsDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# Lock down secrets folder so only current Windows user + SYSTEM can access it
$currentPrincipal = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $SecretsDir /inheritance:r /grant:r "${currentPrincipal}:(OI)(CI)F" "SYSTEM:(OI)(CI)F" | Out-Null

$SeedFile = Join-Path $SecretsDir "signer.seed"
$PubFile = Join-Path $SecretsDir "signer.pub"
$BoltSeedsFile = Join-Path $SecretsDir "bolt.seeds"
$EnvFile = Join-Path $DataDir "node.env"

if ((Test-Path $SeedFile) -and (-not $Force)) {
    $existingPub = if (Test-Path $PubFile) { (Get-Content -Raw $PubFile).Trim() } else { "<unknown>" }
    Write-Host "Signer key already exists at $SecretsDir (use -Force to rotate)." -ForegroundColor Yellow
    Write-Host "Current PUBKEY_HEX : $existingPub" -ForegroundColor Cyan
    Write-Host "Config file        : $EnvFile"
    return
}

$keygenLines = & $SignerExe -keygen 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "astro-signer.exe -keygen failed"
}

$seedHex = $null
$pubHex = $null
foreach ($line in $keygenLines) {
    if ($line -match '^SEED_HEX=([0-9a-fA-F]+)$') {
        $seedHex = $Matches[1].ToLowerInvariant()
    }
    elseif ($line -match '^PUBKEY_HEX=([0-9a-fA-F]+)$') {
        $pubHex = $Matches[1].ToLowerInvariant()
    }
}
if ([string]::IsNullOrWhiteSpace($seedHex) -or [string]::IsNullOrWhiteSpace($pubHex)) {
    throw "Failed to parse -keygen output."
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($SeedFile, "$seedHex`n", $utf8NoBom)
[System.IO.File]::WriteAllText($PubFile, "$pubHex`n", $utf8NoBom)

$boltSeedContent = @(
    "# Astro Bolt Ed25519 signing seeds (one 64-hex seed per line; # comments ignored)",
    "# By default contains your local signer seed (1-of-1 for local Bolt testing).",
    "# To match Onyx 3-of-3 quorum when running Bolt externally, add the remaining signer seeds below.",
    $seedHex
) -join "`n"
[System.IO.File]::WriteAllText($BoltSeedsFile, "$boltSeedContent`n", $utf8NoBom)

foreach ($secretPath in @($SeedFile, $BoltSeedsFile)) {
    & icacls $secretPath /inheritance:r /grant:r "${currentPrincipal}:F" "SYSTEM:F" | Out-Null
}

$envLines = @(
    "# AstroOracle Windows 24/7 Validator Environment (Non-secret paths & network settings)",
    "ASTRO_CHAIN_ID=$ChainId",
    "ASTRO_REALM_PATH=$OracleRealm",
    "ASTRO_V3_REALM_PATH=$OracleV3Realm",
    "ASTRO_BOLT_REALM_PATH=$BoltRealm",
    "ASTRO_GNO_RPC=$GnoRpc",
    "ASTRO_FEEDS=ATOM/USD,BTC/USD,ETH/USD,GNOT/USD,USDC/USD",
    "ASTRO_SIGNER_LISTEN=127.0.0.1:8081",
    "ASTRO_BOLT_LISTEN=127.0.0.1:8090",
    "ASTRO_AGG_LISTEN=127.0.0.1:8080",
    "ASTRO_THRESHOLD=1",
    "ASTRO_ALLOWED_SIGNERS=$pubHex",
    "ASTRO_SIGNER_SEED_FILE=$SeedFile",
    "ASTRO_SIGNER_SEEDS_FILE=$BoltSeedsFile",
    "ASTRO_AGGREGATOR_URL=http://127.0.0.1:8080",
    "ASTRO_WS_STREAM=true"
) -join "`n"
[System.IO.File]::WriteAllText($EnvFile, "$envLines`n", $utf8NoBom)

# Clear sensitive variable from memory promptly
$seedHex = $null
$boltSeedContent = $null

Write-Host ""
Write-Host "[OK] Initialized local AstroOracle Validator keys securely." -ForegroundColor Green
Write-Host "  Secrets folder (ACL locked) : $SecretsDir"
Write-Host "  Environment config          : $EnvFile"
Write-Host "  Public Key (PUBKEY_HEX)     : $pubHex" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Open Become a Signer on the AstroOracle web app and submit PUBKEY_HEX above."
Write-Host "  2. Run: .\offchain\scripts\install-autostart.ps1 -DisableSleep"
Write-Host "  3. Optional HTTPS/WSS public endpoint: .\offchain\scripts\start-tunnel.ps1"
