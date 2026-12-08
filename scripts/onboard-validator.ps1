param(
    [string]$AggregatorUrl = "https://oracle-api.yourdomain.com",
    [string]$Label = "validator-$env:COMPUTERNAME"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OffchainDir = Join-Path $RepoRoot "offchain"
$OutEnv = Join-Path $OffchainDir "deploy\.env.validator"
$Realm = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle"

Write-Host "==> Generating fresh Ed25519 validator keypair via astro-signer -keygen..." -ForegroundColor Cyan
Push-Location $OffchainDir
try {
    $out = & go run ./cmd/astro-signer -keygen 2>&1
    if ($LASTEXITCODE -ne 0) { throw "astro-signer -keygen failed" }
} finally {
    Pop-Location
}

$seedHex = ($out | Where-Object { $_ -match "^SEED_HEX=(.+)$" } | ForEach-Object { $Matches[1] } | Select-Object -First 1)
$pubHex  = ($out | Where-Object { $_ -match "^PUBKEY_HEX=(.+)$" } | ForEach-Object { $Matches[1] } | Select-Object -First 1)
if ([string]::IsNullOrWhiteSpace($seedHex) -or [string]::IsNullOrWhiteSpace($pubHex)) {
    throw "Failed to parse SEED_HEX / PUBKEY_HEX from astro-signer -keygen"
}

$envBody = @"
# Independent AstroOracle Validator Config (NEVER commit or share ASTRO_SIGNER_SEED)
ASTRO_CHAIN_ID=onyx-1
ASTRO_REALM_PATH=$Realm
ASTRO_FEEDS=GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD
ASTRO_WS_STREAM=true
ASTRO_POLL_INTERVAL=2s
ASTRO_AGGREGATOR_URL=$AggregatorUrl
ASTRO_SIGNER_SEED=$seedHex
"@
[System.IO.File]::WriteAllText($OutEnv, $envBody, [System.Text.UTF8Encoding]::new($false))

Write-Host "`nValidator environment written (gitignored): $OutEnv" -ForegroundColor Green
Write-Host "------------------------------------------------------------------------"
Write-Host "SHARE ONLY YOUR PUBLIC KEY WITH ASTROORACLE ADMIN:" -ForegroundColor Yellow
Write-Host "  Label      : $Label"
Write-Host "  PUBKEY_HEX : $pubHex"
Write-Host ""
Write-Host "Admin governance command:"
Write-Host "  gnokey maketx call -pkgpath `"$Realm`" -func `"AddSigner`" -args `"$pubHex`" -args `"$Label`" -gas-fee 150000ugnot -gas-wanted 10000000 -max-deposit 5000000ugnot -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <admin_key>"
Write-Host ""
Write-Host "Start signer container:"
Write-Host "  cd $OffchainDir\deploy; docker compose -f docker-compose.validator.yml up -d --build"
Write-Host "------------------------------------------------------------------------"
