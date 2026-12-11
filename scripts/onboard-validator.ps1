param(
    [Alias("AggregatorUrl")]
    [string]$Aggregators = "https://www.astroteam.site/api/pull,https://pull.astroteam.site",
    [Alias("Label")]
    [string]$Moniker = "validator-$env:COMPUTERNAME",
    [string]$ChainId = "onyx-1",
    [string]$Oracle = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    [string]$Region = "ap-southeast",
    [string]$BoltUrls = "https://bolt.astroteam.site",
    [int]$Port = 8081,
    [string]$SubmitToken = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OffchainDir = Join-Path $RepoRoot "offchain"
$DeployDir = Join-Path $OffchainDir "deploy"
$SecretsDir = Join-Path $DeployDir "secrets"
$SeedFile = Join-Path $SecretsDir "signer.seed"
$OutEnv = Join-Path $DeployDir ".env.validator"
$RegistryRealm = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry"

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

New-Item -ItemType Directory -Force -Path $SecretsDir | Out-Null
[System.IO.File]::WriteAllText($SeedFile, "$seedHex`n", [System.Text.UTF8Encoding]::new($false))

try {
    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $SeedFile /inheritance:r /grant:r "${currentUser}:F" | Out-Null
} catch {
    # Best-effort ACL restriction on Windows
}

$envBody = @"
# Independent AstroOracle Phase H Validator Config (seed stored separately in .\secrets\signer.seed)
ASTRO_CHAIN_ID=$ChainId
ASTRO_REALM_PATH=$Oracle
ASTRO_FEEDS=GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD
ASTRO_WS_STREAM=true
ASTRO_POLL_INTERVAL=2s
ASTRO_SIGNER_PORT=$Port
ASTRO_SIGNER_SEED_FILE=/run/secrets/signer.seed
ASTRO_AGGREGATOR_URLS=$Aggregators
ASTRO_BOLT_URLS=$BoltUrls
ASTRO_SUBMIT_TOKEN=$SubmitToken
ASTRO_REGION=$Region
ASTRO_MONIKER=$Moniker
"@
[System.IO.File]::WriteAllText($OutEnv, $envBody, [System.Text.UTF8Encoding]::new($false))

Write-Host "`nIsolated seed written (gitignored): $SeedFile" -ForegroundColor Green
Write-Host "Validator environment written (gitignored): $OutEnv" -ForegroundColor Green
Write-Host "------------------------------------------------------------------------"
Write-Host "SHARE ONLY YOUR PUBLIC KEY (NEVER deploy\secrets\signer.seed):" -ForegroundColor Yellow
Write-Host "  Moniker    : $Moniker"
Write-Host "  Region     : $Region"
Write-Host "  PUBKEY_HEX : $pubHex"
Write-Host ""
Write-Host "1) Applicant command (onboard via registry):"
Write-Host "   gnokey maketx call -pkgpath `"$RegistryRealm`" -func `"ApplyAsSigner`" -args `"$pubHex`" -args `"$Moniker`" -args `"Independent Operator`" -args `"$Region`" -args `"github.com/handle`" -args `"4 vCPU · 8 GB RAM · Docker hardened Ed25519`" -gas-fee 150000ugnot -gas-wanted 15000000 -max-deposit 3000000ugnot -chainid `"$ChainId`" -remote https://rpc.onyx.testnets.gno.land:443 <your_key>"
Write-Host ""
Write-Host "2) Admin governance whitelist command (oracle_v2):"
Write-Host "   gnokey maketx call -pkgpath `"$Oracle`" -func `"AddSigner`" -args `"$pubHex`" -args `"$Moniker`" -gas-fee 150000ugnot -gas-wanted 10000000 -max-deposit 5000000ugnot -chainid `"$ChainId`" -remote https://rpc.onyx.testnets.gno.land:443 <admin_key>"
Write-Host ""
Write-Host "3) Start hardened signer container (or native Windows supervisor):"
Write-Host "   cd $DeployDir; docker compose -f docker-compose.validator.yml up -d --build"
Write-Host "------------------------------------------------------------------------"
