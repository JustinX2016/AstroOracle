param(
    [string]$Namespace = "",
    [string]$Prefix = "astrooracle",
    [string]$KeyName = "",
    [string]$Password = "",
    [switch]$InsecurePasswordStdin,
    [string]$HomeDir = "",
    [string]$ChainID = "onyx-1",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "45000000",
    [string]$MaxDeposit = "50000000ugnot",
    [string]$GnokeyBin = "gnokey",
    [switch]$StageOnly,
    [switch]$SimulateOnly,
    [switch]$Bootstrap,
    [string[]]$Signers = @(
        "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b",
        "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8",
        "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"
    )
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$GnoSrc = Join-Path $RepoRoot "gno"
$StageRoot = Join-Path $RepoRoot "build\onyx\gno"

if ([string]::IsNullOrWhiteSpace($Namespace)) {
    throw "Please provide -Namespace (your Gno address g1... or registered Onyx username)."
}

$Namespace = $Namespace.Trim().Trim('/')
$Prefix = $Prefix.Trim().Trim('/')

Write-Host "==> [1/5] Pre-flight GnoVM tests on source workspace..." -ForegroundColor Cyan
Push-Location $GnoSrc
try {
    & gno test -v ./...
    if ($LASTEXITCODE -ne 0) { throw "gno test failed" }
} finally {
    Pop-Location
}

Write-Host "==> [2/5] Staging Onyx packages under namespace '$Namespace/$Prefix'..." -ForegroundColor Cyan
if (Test-Path $StageRoot) {
    Remove-Item -Recurse -Force $StageRoot
}
New-Item -ItemType Directory -Force -Path $StageRoot | Out-Null
Copy-Item (Join-Path $GnoSrc "gnowork.toml") (Join-Path $StageRoot "gnowork.toml")

$Packages = @(
    @{ Rel = "p\astrooracle\types";      PkgPath = "gno.land/p/$Namespace/$Prefix/types" },
    @{ Rel = "p\astrooracle\verifier";   PkgPath = "gno.land/p/$Namespace/$Prefix/verifier" },
    @{ Rel = "p\astrooracle\ringbuf";    PkgPath = "gno.land/p/$Namespace/$Prefix/ringbuf" },
    @{ Rel = "r\astrooracle\oracle";     PkgPath = "gno.land/r/$Namespace/$Prefix/oracle" },
    @{ Rel = "r\astrooracle\demo_vault"; PkgPath = "gno.land/r/$Namespace/$Prefix/demo_vault" }
)

foreach ($pkg in $Packages) {
    $srcDir = Join-Path $GnoSrc $pkg.Rel
    $dstDir = Join-Path $StageRoot $pkg.Rel
    New-Item -ItemType Directory -Force -Path $dstDir | Out-Null

    Get-ChildItem -Path $srcDir -File | Where-Object { $_.Name -notlike "*_test.gno" } | ForEach-Object {
        $content = Get-Content -Raw -Path $_.FullName
        $content = $content.Replace("gno.land/p/astrooracle/", "gno.land/p/$Namespace/$Prefix/")
        $content = $content.Replace("gno.land/r/astrooracle/", "gno.land/r/$Namespace/$Prefix/")
        [System.IO.File]::WriteAllText((Join-Path $dstDir $_.Name), $content, [System.Text.UTF8Encoding]::new($false))
    }
}

Write-Host "==> [3/5] Verifying staged Onyx import graph..." -ForegroundColor Cyan
Push-Location $StageRoot
try {
    & gno list ./...
    if ($LASTEXITCODE -ne 0) { throw "gno list failed on staged Onyx workspace" }
} finally {
    Pop-Location
}

if ($StageOnly) {
    Write-Host "==> StageOnly complete. Staged workspace: $StageRoot" -ForegroundColor Green
    exit 0
}

if ([string]::IsNullOrWhiteSpace($KeyName)) {
    throw "Please provide -KeyName for gnokey maketx addpkg (or pass -StageOnly)."
}

function Invoke-Gnokey {
    param([string[]]$ArgsList)
    $cmdArgs = @($ArgsList)
    if (-not [string]::IsNullOrWhiteSpace($HomeDir)) {
        $cmdArgs += @("-home", $HomeDir)
    }
    if ($InsecurePasswordStdin -or -not [string]::IsNullOrWhiteSpace($Password)) {
        $cmdArgs += "-insecure-password-stdin=true"
    }

    $maxAttempts = 3
    for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            if ($InsecurePasswordStdin -or -not [string]::IsNullOrWhiteSpace($Password)) {
                $output = ($Password + "`n") | & $GnokeyBin @cmdArgs 2>&1
            } else {
                $output = & $GnokeyBin @cmdArgs 2>&1
            }
            $exitCode = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $prevPref
        }

        $joined = ($output | Out-String)
        $output | ForEach-Object { Write-Host $_ }
        if ($exitCode -eq 0) {
            Start-Sleep -Seconds 3
            return
        }

        $isTransient = $joined -match "unexpected node|GetBlockNode|invalid sequence|timeout|EOF"
        if ($isTransient -and $attempt -lt $maxAttempts) {
            Write-Host "    Transient RPC error on attempt $attempt/$maxAttempts, retrying in 4s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 4
            continue
        }
        throw "gnokey command failed with exit code $exitCode"
    }
}

function Get-OracleState {
    param([string]$PkgPath)
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $qArgs = @("query", "-remote", $Remote, "-data", "$PkgPath.ExportStateJSON()", "vm/qeval")
        $raw = & $GnokeyBin @qArgs 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0) {
            return $null
        }
        if ($raw -match 'data:\s*"((?:[^"\\]|\\.)*)"') {
            $jsonText = [System.Text.RegularExpressions.Regex]::Unescape($Matches[1])
            return ($jsonText | ConvertFrom-Json)
        }
        return $null
    } finally {
        $ErrorActionPreference = $prevPref
    }
}

function Test-PackageDeployed {
    param([string]$PkgPath)
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $null = & $GnokeyBin query -remote $Remote vm/qfile -data "$PkgPath/gnomod.toml" 2>&1
        return ($LASTEXITCODE -eq 0)
    } finally {
        $ErrorActionPreference = $prevPref
    }
}

$simFlag = if ($SimulateOnly) { "only" } else { "test" }

Write-Host "==> [4/5] Deploying packages to $ChainID ($Remote) [simulate=$simFlag]..." -ForegroundColor Cyan
foreach ($pkg in $Packages) {
    if (-not $SimulateOnly -and (Test-PackageDeployed -PkgPath $pkg.PkgPath)) {
        Write-Host " -> skipping $($pkg.PkgPath) (already deployed)" -ForegroundColor DarkGray
        continue
    }
    $pkgDir = Join-Path $StageRoot $pkg.Rel
    Write-Host " -> addpkg $($pkg.PkgPath)" -ForegroundColor Yellow
    Invoke-Gnokey -ArgsList @(
        "maketx", "addpkg",
        "-pkgpath", $pkg.PkgPath,
        "-pkgdir", $pkgDir,
        "-gas-fee", $GasFee,
        "-gas-wanted", $GasWanted,
        "-max-deposit", $MaxDeposit,
        "-chainid", $ChainID,
        "-remote", $Remote,
        "-simulate", $simFlag,
        $KeyName
    )
}

if ($SimulateOnly) {
    Write-Host "==> SimulateOnly complete. No on-chain transactions were broadcast." -ForegroundColor Green
    exit 0
}

$OraclePath = "gno.land/r/$Namespace/$Prefix/oracle"
$VaultPath  = "gno.land/r/$Namespace/$Prefix/demo_vault"

if ($Bootstrap) {
    Write-Host "==> [5/5] Bootstrapping signers, quorum threshold, and default USD feeds..." -ForegroundColor Cyan
    $state = Get-OracleState -PkgPath $OraclePath
    $existingSigners = @()
    $existingFeeds = @()
    $currentThreshold = 0
    if ($null -ne $state) {
        if ($state.signers) {
            $existingSigners = @($state.signers | ForEach-Object { $_.pub_key.ToLowerInvariant() })
        }
        if ($state.feeds) {
            $existingFeeds = @($state.feeds | ForEach-Object { $_.id })
        }
        $currentThreshold = [int]$state.threshold
    }

    $idx = 1
    foreach ($pub in $Signers) {
        if ($existingSigners -contains $pub.ToLowerInvariant()) {
            Write-Host "    Skipping AddSigner signer-$idx ($pub already registered)" -ForegroundColor DarkGray
            $idx++
            continue
        }
        Write-Host "    Registering signer-$idx ($pub)..." -ForegroundColor Gray
        Invoke-Gnokey -ArgsList @(
            "maketx", "call",
            "-pkgpath", $OraclePath,
            "-func", "AddSigner",
            "-args", $pub,
            "-args", "signer-$idx",
            "-gas-fee", $GasFee,
            "-gas-wanted", "10000000",
            "-max-deposit", "5000000ugnot",
            "-chainid", $ChainID,
            "-remote", $Remote,
            $KeyName
        )
        $idx++
    }

    $threshold = [Math]::Min(3, $Signers.Count)
    if ($currentThreshold -eq $threshold) {
        Write-Host "    Skipping SetThreshold ($threshold already set)" -ForegroundColor DarkGray
    } else {
        Write-Host "    Setting quorum threshold to $threshold..." -ForegroundColor Gray
        Invoke-Gnokey -ArgsList @(
            "maketx", "call",
            "-pkgpath", $OraclePath,
            "-func", "SetThreshold",
            "-args", "$threshold",
            "-gas-fee", $GasFee,
            "-gas-wanted", "10000000",
            "-chainid", $ChainID,
            "-remote", $Remote,
            $KeyName
        )
    }

    $defaultFeeds = @("GNOT/USD", "BTC/USD", "ETH/USD", "USDC/USD", "ATOM/USD")
    foreach ($feed in $defaultFeeds) {
        if ($existingFeeds -contains $feed) {
            Write-Host "    Skipping RegisterFeed $feed (already registered)" -ForegroundColor DarkGray
            continue
        }
        Write-Host "    Registering feed $feed..." -ForegroundColor Gray
        Invoke-Gnokey -ArgsList @(
            "maketx", "call",
            "-pkgpath", $OraclePath,
            "-func", "RegisterFeed",
            "-args", $feed,
            "-args", "8",
            "-args", "300",
            "-args", "1000",
            "-args", "60",
            "-args", "15",
            "-args", "30",
            "-args", "32",
            "-gas-fee", $GasFee,
            "-gas-wanted", "12000000",
            "-max-deposit", "10000000ugnot",
            "-chainid", $ChainID,
            "-remote", $Remote,
            $KeyName
        )
    }
}

# Persist .env.onyx and web/public/network-config.json
$envContent = @"
ASTRO_CHAIN_ID=$ChainID
ASTRO_GNO_RPC=$Remote
ASTRO_REALM_PATH=$OraclePath
ASTRO_VAULT_PATH=$VaultPath
ASTRO_THRESHOLD=$([Math]::Min(3, $Signers.Count))
ASTRO_ALLOWED_SIGNERS=$($Signers -join ",")
ASTRO_RELAYER_KEY=$KeyName
"@
[System.IO.File]::WriteAllText((Join-Path $RepoRoot ".env.onyx"), $envContent, [System.Text.UTF8Encoding]::new($false))

$netConfig = @{
    defaultNetwork = "onyx"
    networks = @(
        @{
            id = "onyx"
            label = "Gno.land Onyx Testnet"
            chainId = $ChainID
            rpcUrl = $Remote
            proxyRpcPath = "/api/onyx-rpc"
            gnowebUrl = "https://onyx.testnets.gno.land"
            faucetUrl = "https://onyx.testnets.gno.land/faucet"
            explorerUrl = "https://gnoscan.io"
            oracleRealm = $OraclePath
            vaultRealm = $VaultPath
            aggregatorUrl = "http://127.0.0.1:8080"
        },
        @{
            id = "local"
            label = "Local Devnet (gnodev)"
            chainId = "dev"
            rpcUrl = "http://127.0.0.1:26657"
            proxyRpcPath = "/api/local-rpc"
            gnowebUrl = "http://127.0.0.1:8888"
            faucetUrl = ""
            explorerUrl = ""
            oracleRealm = "gno.land/r/astrooracle/oracle"
            vaultRealm = "gno.land/r/astrooracle/demo_vault"
            aggregatorUrl = "http://127.0.0.1:8080"
        }
    )
} | ConvertTo-Json -Depth 5

$netConfigPath = Join-Path $RepoRoot "web\public\network-config.json"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $netConfigPath) | Out-Null
[System.IO.File]::WriteAllText($netConfigPath, $netConfig, [System.Text.UTF8Encoding]::new($false))

Write-Host "==> Onyx deployment complete!" -ForegroundColor Green
Write-Host "    Oracle Realm : $OraclePath"
Write-Host "    Demo Vault   : $VaultPath"
Write-Host "    GnoWeb URL   : https://onyx.testnets.gno.land/r/$Namespace/$Prefix/oracle"
Write-Host "    Saved config : .env.onyx & web/public/network-config.json"
