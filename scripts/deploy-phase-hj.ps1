param(
    [string]$Namespace = "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
    [string]$Prefix = "astrooracle",
    [string]$KeyName = "",
    [string]$HomeDir = "",
    [string]$Password = "",
    [switch]$InsecurePasswordStdin,
    [string]$ChainID = "onyx-1",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "45000000",
    [string]$MaxDeposit = "50000000ugnot",
    [string]$GnokeyBin = "gnokey",
    [string[]]$Packages = @("registry_v2", "vrf", "functions"),
    [switch]$StageOnly,
    [switch]$SimulateOnly
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$GnoSrc = Join-Path $RepoRoot "gno"
$StageRoot = Join-Path $RepoRoot "build\onyx-hj\gno"

$Namespace = $Namespace.Trim().Trim('/')
$Prefix = $Prefix.Trim().Trim('/')

Write-Host "==> [1/4] Pre-flight GnoVM tests on Phase H/J realms..." -ForegroundColor Cyan
Push-Location $GnoSrc
try {
    & gno test -v ./r/astrooracle/registry_v2/... ./r/astrooracle/vrf/... ./r/astrooracle/functions/...
    if ($LASTEXITCODE -ne 0) { throw "gno test failed" }
} finally {
    Pop-Location
}

Write-Host "==> [2/4] Staging Phase H/J packages under 'gno.land/r/$Namespace/$Prefix'..." -ForegroundColor Cyan
if (Test-Path $StageRoot) {
    Remove-Item -Recurse -Force $StageRoot
}
New-Item -ItemType Directory -Force -Path $StageRoot | Out-Null
Copy-Item (Join-Path $GnoSrc "gnowork.toml") (Join-Path $StageRoot "gnowork.toml")

foreach ($name in $Packages) {
    $srcDir = Join-Path $GnoSrc "r\astrooracle\$name"
    if (-not (Test-Path $srcDir)) {
        throw "Unknown realm package: $srcDir"
    }
    $dstDir = Join-Path $StageRoot "r\astrooracle\$name"
    New-Item -ItemType Directory -Force -Path $dstDir | Out-Null

    Get-ChildItem -Path $srcDir -File | Where-Object {
        $_.Name -notlike "*_test.gno" -and $_.Name -notlike "*_filetest.gno"
    } | ForEach-Object {
        $content = Get-Content -Raw -Path $_.FullName
        $content = $content.Replace("gno.land/p/astrooracle/", "gno.land/p/$Namespace/$Prefix/")
        $content = $content.Replace("gno.land/r/astrooracle/", "gno.land/r/$Namespace/$Prefix/")
        [System.IO.File]::WriteAllText((Join-Path $dstDir $_.Name), $content, [System.Text.UTF8Encoding]::new($false))
    }
}

Write-Host "==> [3/4] Staged files:" -ForegroundColor Cyan
Get-ChildItem -Path $StageRoot -Recurse -File | ForEach-Object {
    Write-Host ("    " + $_.FullName.Replace("$StageRoot\", "")) -ForegroundColor DarkGray
}

if ($StageOnly) {
    Write-Host "==> StageOnly complete. Staged workspace: $StageRoot" -ForegroundColor Green
    exit 0
}

if ([string]::IsNullOrWhiteSpace($KeyName)) {
    throw "Please provide -KeyName for gnokey maketx addpkg (or pass -StageOnly)."
}

function Test-PackageEnabled {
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

function Wait-PackageEnabled {
    param([string]$PkgPath, [int]$MaxWaitSec = 35)
    $deadline = (Get-Date).AddSeconds($MaxWaitSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-PackageEnabled -PkgPath $PkgPath) {
            return $true
        }
        Start-Sleep -Seconds 3
    }
    return $false
}

function Invoke-AddPkg {
    param([string]$PkgPath, [string]$PkgDir)
    $cmdArgs = @(
        "maketx", "addpkg",
        "-pkgpath", $PkgPath,
        "-pkgdir", $PkgDir,
        "-gas-fee", $GasFee,
        "-gas-wanted", $GasWanted,
        "-max-deposit", $MaxDeposit,
        "-chainid", $ChainID,
        "-remote", $Remote
    )
    if ($SimulateOnly) {
        $cmdArgs += @("-simulate", "only")
    }
    if (-not [string]::IsNullOrWhiteSpace($HomeDir)) {
        $cmdArgs += @("-home", $HomeDir)
    }
    if ($InsecurePasswordStdin -or -not [string]::IsNullOrWhiteSpace($Password)) {
        $cmdArgs += "-insecure-password-stdin=true"
    }
    $cmdArgs += $KeyName

    $maxAttempts = 2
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
            return
        }
        $isTransient = $joined -match "unexpected node|GetBlockNode|invalid sequence|timeout|EOF"
        if ($isTransient -and $attempt -lt $maxAttempts) {
            Write-Host "    Transient RPC error on attempt $attempt/$maxAttempts, retrying in 3s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
            continue
        }
        throw "gnokey maketx addpkg failed for $PkgPath (exit=$exitCode)"
    }
}

Write-Host "==> [4/4] Deploying Phase H/J realms to $ChainID ($Remote)..." -ForegroundColor Cyan
foreach ($name in $Packages) {
    $pkgPath = "gno.land/r/$Namespace/$Prefix/$name"
    $pkgDir = Join-Path $StageRoot "r\astrooracle\$name"

    if (-not $SimulateOnly -and (Test-PackageEnabled -PkgPath $pkgPath)) {
        Write-Host " -> SKIP $pkgPath (already enabled on-chain)" -ForegroundColor DarkGray
        continue
    }

    Write-Host " -> DEPLOY $pkgPath" -ForegroundColor Yellow
    Invoke-AddPkg -PkgPath $pkgPath -PkgDir $pkgDir

    if (-not $SimulateOnly) {
        if (Wait-PackageEnabled -PkgPath $pkgPath -MaxWaitSec 35) {
            Write-Host "    ENABLED $pkgPath (verified via vm/qfile)" -ForegroundColor Green
        } else {
            throw "Timed out waiting for $pkgPath activation via vm/qfile"
        }
    }
}

Write-Host "==> Phase H/J deployment finished cleanly." -ForegroundColor Green
