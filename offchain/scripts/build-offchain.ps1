#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$OutDir
)

$ErrorActionPreference = "Stop"
$ScriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OffchainDir = Split-Path -Parent $ScriptsDir
if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path $OffchainDir "bin"
}

if (-not (Get-Command go -ErrorAction SilentlyContinue)) {
    throw "Go toolchain not found in PATH. Install Go 1.22+ first."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$Targets = @(
    @{ Name = "astro-signer.exe";     Pkg = "./cmd/astro-signer" },
    @{ Name = "astro-bolt.exe";       Pkg = "./cmd/astro-bolt" },
    @{ Name = "astro-aggregator.exe"; Pkg = "./cmd/astro-aggregator" },
    @{ Name = "astro-relayer.exe";    Pkg = "./cmd/astro-relayer" },
    @{ Name = "astro-keeper.exe";     Pkg = "./cmd/astro-keeper" }
)

Push-Location $OffchainDir
try {
    $env:CGO_ENABLED = "0"
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"

    Write-Host "Building AstroOracle off-chain binaries into $OutDir ..." -ForegroundColor Cyan
    foreach ($t in $Targets) {
        $dest = Join-Path $OutDir $t.Name
        & go build -trimpath -ldflags="-s -w" -o $dest $t.Pkg
        if ($LASTEXITCODE -ne 0) {
            throw "go build failed for $($t.Pkg)"
        }
        $info = Get-Item $dest
        $hash = (Get-FileHash -Algorithm SHA256 -Path $dest).Hash.Substring(0, 16)
        Write-Host ("  [OK] {0,-24} {1,7:N1} KB  sha256:{2}..." -f $t.Name, ($info.Length / 1KB), $hash) -ForegroundColor Green
    }
}
finally {
    Pop-Location
}
