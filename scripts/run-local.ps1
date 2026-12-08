param(
    [ValidateSet("local", "onyx")]
    [string]$Mode = "local",
    [string]$ChainID = "",
    [string]$RpcUrl = "",
    [string]$RealmPath = "",
    [string]$Feeds = "GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD",
    [switch]$LivePrices,
    [switch]$SkipWeb,
    [switch]$SkipGnodev,
    [string]$KeyName = "astro_onyx",
    [string]$HomeDir = "",
    [string]$GnokeyBin = "gnokey",
    [string]$RelayerAddress = "",
    [string]$GasFee = "auto",
    [string]$GasWanted = "auto",
    [string]$AlertWebhook = "",
    [string]$Password = "",
    [bool]$InsecurePasswordStdin = $true,
    [bool]$DryRun = $true
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OffchainDir = Join-Path $RepoRoot "offchain"
$GnoDir = Join-Path $RepoRoot "gno"
$WebDir = Join-Path $RepoRoot "web"

if ([string]::IsNullOrWhiteSpace($ChainID)) {
    $ChainID = if ($Mode -eq "onyx") { "onyx-1" } else { "dev" }
}
if ([string]::IsNullOrWhiteSpace($RpcUrl)) {
    $RpcUrl = if ($Mode -eq "onyx") { "https://rpc.onyx.testnets.gno.land:443" } else { "http://127.0.0.1:26657" }
}
if ([string]::IsNullOrWhiteSpace($RealmPath)) {
    $RealmPath = if ($Mode -eq "onyx") {
        "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle"
    } else {
        "gno.land/r/astrooracle/oracle"
    }
}

$SignerConfigs = @(
    @{ Port = 8081; Seed = "617374726f6f7261636c652d746573742d7369676e65722d3030303030303031"; Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"; Mock = "GNOT/USD=0.0378,BTC/USD=47700,ETH/USD=1488,USDC/USD=1.0001,ATOM/USD=1.074" },
    @{ Port = 8082; Seed = "617374726f6f7261636c652d746573742d7369676e65722d3030303030303032"; Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"; Mock = "GNOT/USD=0.03782,BTC/USD=47710,ETH/USD=1489,USDC/USD=1.0000,ATOM/USD=1.075" },
    @{ Port = 8083; Seed = "617374726f6f7261636c652d746573742d7369676e65722d3030303030303033"; Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"; Mock = "GNOT/USD=0.03785,BTC/USD=47720,ETH/USD=1490,USDC/USD=0.9999,ATOM/USD=1.076" }
)
$AllowedCSV = ($SignerConfigs | ForEach-Object { $_.Pub }) -join ","

Write-Host "==> Building Go binaries in offchain/bin..." -ForegroundColor Cyan
$BinDir = Join-Path $OffchainDir "bin"
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
Push-Location $OffchainDir
try {
    & go build -o (Join-Path $BinDir "astro-aggregator.exe") ./cmd/astro-aggregator
    & go build -o (Join-Path $BinDir "astro-signer.exe") ./cmd/astro-signer
    & go build -o (Join-Path $BinDir "astro-relayer.exe") ./cmd/astro-relayer
} finally {
    Pop-Location
}

$procs = @()
try {
    if ($Mode -eq "local" -and -not $SkipGnodev) {
        Write-Host "==> Starting gnodev local (-empty-blocks=true)..." -ForegroundColor Cyan
        $procs += Start-Process -FilePath "gnodev" -ArgumentList @("local", "-empty-blocks=true") -WorkingDirectory $GnoDir -PassThru -NoNewWindow
        Start-Sleep -Seconds 3
    }

    Write-Host "==> Starting astro-aggregator on :8080 (chain=$ChainID, rpc=$RpcUrl)..." -ForegroundColor Cyan
    $procs += Start-Process -FilePath (Join-Path $BinDir "astro-aggregator.exe") -ArgumentList @(
        "-listen", ":8080",
        "-chain-id", $ChainID,
        "-realm", $RealmPath,
        "-gno-rpc", $RpcUrl,
        "-threshold", "3",
        "-signers", $AllowedCSV
    ) -WorkingDirectory $OffchainDir -PassThru -NoNewWindow

    Start-Sleep -Milliseconds 600

    foreach ($s in $SignerConfigs) {
        $sArgs = @(
            "-listen", ":$($s.Port)",
            "-chain-id", $ChainID,
            "-realm", $RealmPath,
            "-feeds", $Feeds,
            "-seed", $s.Seed,
            "-aggregator", "http://127.0.0.1:8080"
        )
        if (-not $LivePrices) {
            $sArgs += @("-mock-prices", $s.Mock)
        }
        Write-Host "==> Starting astro-signer on :$($s.Port)..." -ForegroundColor Cyan
        $procs += Start-Process -FilePath (Join-Path $BinDir "astro-signer.exe") -ArgumentList $sArgs -WorkingDirectory $OffchainDir -PassThru -NoNewWindow
    }

    $rArgs = @(
        "-aggregator", "http://127.0.0.1:8080",
        "-rpc-endpoints", $RpcUrl,
        "-chain-id", $ChainID,
        "-realm", $RealmPath,
        "-key", $KeyName,
        "-gnokey-bin", $GnokeyBin,
        "-gas-fee", $GasFee,
        "-gas-wanted", $GasWanted,
        "-feeds", $Feeds,
        "-listen", ":9091",
        "-dry-run=$($DryRun.ToString().ToLower())"
    )
    if (-not [string]::IsNullOrWhiteSpace($HomeDir)) {
        $rArgs += @("-home", $HomeDir)
    }
    if (-not [string]::IsNullOrWhiteSpace($RelayerAddress)) {
        $rArgs += @("-address", $RelayerAddress)
    }
    if (-not [string]::IsNullOrWhiteSpace($AlertWebhook)) {
        $rArgs += @("-alert-webhook", $AlertWebhook)
    }
    if ($InsecurePasswordStdin -or -not [string]::IsNullOrWhiteSpace($Password)) {
        $rArgs += @("-password", $Password, "-insecure-password-stdin=true")
    }
    Write-Host "==> Starting astro-relayer (dry-run=$DryRun, gas=$GasWanted/$GasFee)..." -ForegroundColor Cyan
    $procs += Start-Process -FilePath (Join-Path $BinDir "astro-relayer.exe") -ArgumentList $rArgs -WorkingDirectory $OffchainDir -PassThru -NoNewWindow

    if (-not $SkipWeb -and (Test-Path (Join-Path $WebDir "package.json"))) {
        Write-Host "==> Starting Web UI at http://127.0.0.1:5173 ..." -ForegroundColor Cyan
        $procs += Start-Process -FilePath "npm.cmd" -ArgumentList @("run", "dev") -WorkingDirectory $WebDir -PassThru -NoNewWindow
    }

    Write-Host "`nAstroOracle stack is running. Metrics: http://127.0.0.1:9091/metrics | Aggregator: http://127.0.0.1:8080/v1/prices" -ForegroundColor Green
    while ($true) { Start-Sleep -Seconds 2 }
} finally {
    Write-Host "`n==> Stopping AstroOracle processes..." -ForegroundColor Yellow
    foreach ($p in $procs) {
        if ($p -and -not $p.HasExited) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
}
