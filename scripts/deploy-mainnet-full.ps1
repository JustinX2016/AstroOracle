param(
    [string]$Namespace = "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
    [string]$Prefix = "astrooracle",
    [string]$KeyName = "",
    [string]$HomeDir = "",
    [string]$Password = "",
    [switch]$InsecurePasswordStdin,
    [string]$ChainID = "gnoland-1",
    [string]$Remote = "https://rpc.gno.land:443",
    [string]$GasFee = "80000ugnot",
    [string]$GasWanted = "75000000",
    [string]$MaxDeposit = "12000000ugnot",
    [string]$StageSubdir = "",
    [string]$GnoBin = "",
    [string]$GnokeyBin = "",
    [switch]$StageOnly,
    [switch]$SimulateOnly,
    [switch]$AllowInert
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$GnoSrc = Join-Path $RepoRoot "gno"
if ([string]::IsNullOrWhiteSpace($StageSubdir)) {
    $StageSubdir = "$($ChainID.Trim())-full"
}
$StageRoot = Join-Path $RepoRoot "build\$StageSubdir\gno"

$Namespace = $Namespace.Trim().Trim('/')
$Prefix = $Prefix.Trim().Trim('/')

if ([string]::IsNullOrWhiteSpace($GnoBin)) {
    if (Get-Command gno -ErrorAction SilentlyContinue) {
        $GnoBin = "gno"
    } elseif (Test-Path "C:\Users\Hi\tools\gno.exe") {
        $GnoBin = "C:\Users\Hi\tools\gno.exe"
    } else {
        throw "gno binary not found on PATH or C:\Users\Hi\tools\gno.exe"
    }
}

if ([string]::IsNullOrWhiteSpace($GnokeyBin)) {
    if (Get-Command gnokey -ErrorAction SilentlyContinue) {
        $GnokeyBin = "gnokey"
    } elseif (Test-Path "C:\Users\Hi\tools\gnokey.exe") {
        $GnokeyBin = "C:\Users\Hi\tools\gnokey.exe"
    } else {
        throw "gnokey binary not found on PATH or C:\Users\Hi\tools\gnokey.exe"
    }
}

$InertMode = $AllowInert -or ($ChainID.Trim() -eq "gnoland-1")

$Packages = @(
    @{ Kind = "p"; Name = "types_v2"; Stack = "Shared" },
    @{ Kind = "p"; Name = "ringbuf_v2"; Stack = "Shared" },
    @{ Kind = "p"; Name = "codec_v3"; Stack = "v3 Core" },
    @{ Kind = "p"; Name = "verifier_v3"; Stack = "v3 Core" },
    @{ Kind = "p"; Name = "verifier_v2"; Stack = "v2 Ecosystem" },
    @{ Kind = "p"; Name = "gnoswap_twap"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "committee"; Stack = "v3 Core" },
    @{ Kind = "r"; Name = "fee_escrow"; Stack = "v3 Core" },
    @{ Kind = "r"; Name = "oracle_v3"; Stack = "v3 Core" },
    @{ Kind = "r"; Name = "oracle_v2"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "bolt_v2"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "registry_v2"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "por_v2"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "vrf"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "functions"; Stack = "v2 Ecosystem" },
    @{ Kind = "r"; Name = "demo_vault_v2"; Stack = "v2 Ecosystem" }
)

Write-Host "==> [1/4] Pre-flight GnoVM tests on all 16 AstroOracle packages & realms..." -ForegroundColor Cyan
$TestTargets = $Packages | ForEach-Object { "./$($_.Kind)/astrooracle/$($_.Name)/..." }
Push-Location $GnoSrc
try {
    & $GnoBin test -v @TestTargets
    if ($LASTEXITCODE -ne 0) { throw "gno test failed" }
} finally {
    Pop-Location
}

Write-Host "==> [2/4] Staging all 16 AstroOracle packages under 'gno.land/{p,r}/$Namespace/$Prefix'..." -ForegroundColor Cyan
if (Test-Path $StageRoot) {
    Remove-Item -Recurse -Force $StageRoot
}
New-Item -ItemType Directory -Force -Path $StageRoot | Out-Null
Copy-Item (Join-Path $GnoSrc "gnowork.toml") (Join-Path $StageRoot "gnowork.toml")

foreach ($pkg in $Packages) {
    $kind = $pkg.Kind
    $name = $pkg.Name
    $srcDir = Join-Path $GnoSrc "$kind\astrooracle\$name"
    if (-not (Test-Path $srcDir)) {
        throw "Missing source package: $srcDir"
    }
    $dstDir = Join-Path $StageRoot "$kind\astrooracle\$name"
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

Write-Host "==> [3/4] Staged packages ($($Packages.Count) total):" -ForegroundColor Cyan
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

        $output | ForEach-Object { Write-Host $_ }
        if ($exitCode -eq 0) {
            $joinedOk = ($output | Out-String)
            $txHash = if ($joinedOk -match "TX HASH:\s*(\S+)") { $Matches[1] } else { "" }
            $height = if ($joinedOk -match "HEIGHT:\s*(\d+)") { $Matches[1] } else { "" }
            return @{ TxHash = $txHash; Height = $height }
        }
        $joined = ($output | Out-String)
        $isTransient = $joined -match "unexpected node|GetBlockNode|invalid sequence|timeout|EOF"
        if ($isTransient -and $attempt -lt $maxAttempts) {
            Write-Host "    Transient RPC error on attempt $attempt/$maxAttempts, retrying in 3s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
            continue
        }
        throw "gnokey maketx addpkg failed for $PkgPath (exit=$exitCode)"
    }
}

Write-Host "==> [4/4] Submitting full 16-package AstroOracle stack to $ChainID ($Remote) (AllowInert=$InertMode)..." -ForegroundColor Cyan
foreach ($pkg in $Packages) {
    $kind = $pkg.Kind
    $name = $pkg.Name
    $pkgPath = "gno.land/$kind/$Namespace/$Prefix/$name"
    $pkgDir = Join-Path $StageRoot "$kind\astrooracle\$name"

    if (-not $SimulateOnly -and (Test-PackageEnabled -PkgPath $pkgPath)) {
        Write-Host " -> SKIP $pkgPath (already enabled on-chain)" -ForegroundColor DarkGray
        continue
    }

    Write-Host " -> DEPLOY [$($pkg.Stack)] $pkgPath" -ForegroundColor Yellow
    $res = Invoke-AddPkg -PkgPath $pkgPath -PkgDir $pkgDir

    if (-not $SimulateOnly) {
        if ($InertMode) {
            if (Test-PackageEnabled -PkgPath $pkgPath) {
                Write-Host "    ENABLED $pkgPath (Height=$($res.Height) TX=$($res.TxHash))" -ForegroundColor Green
            } elseif (-not [string]::IsNullOrWhiteSpace($res.TxHash) -and [int]$res.Height -gt 0) {
                Write-Host "    PARKED (inert) $pkgPath (Height=$($res.Height) TX=$($res.TxHash))" -ForegroundColor Cyan
            } else {
                throw "Missing TX HASH or HEIGHT after addpkg for $pkgPath"
            }
        } else {
            if (Wait-PackageEnabled -PkgPath $pkgPath -MaxWaitSec 35) {
                Write-Host "    ENABLED $pkgPath (verified via vm/qfile)" -ForegroundColor Green
            } else {
                throw "Timed out waiting for $pkgPath activation via vm/qfile"
            }
        }
    }
}

Write-Host "==> Full AstroOracle ($ChainID) submission finished cleanly." -ForegroundColor Green
