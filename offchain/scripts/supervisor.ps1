#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet("signer-bolt", "all", "signer", "bolt")]
    [string]$Mode = "signer-bolt",
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [switch]$WithTunnel
)

$ErrorActionPreference = "Stop"
$ScriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OffchainDir = Split-Path -Parent $ScriptsDir
$BinDir = Join-Path $OffchainDir "bin"
$EnvFile = Join-Path $DataDir "node.env"
$LogsDir = Join-Path $DataDir "logs"
$PidFile = Join-Path $DataDir "supervisor.pid"
$ChildPidsFile = Join-Path $DataDir "children.pids.json"
$SupervisorLog = Join-Path $LogsDir "supervisor.log"

New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

function Write-SupLog {
    param([string]$Level, [string]$Message)
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    $line = "[$ts] [$Level] $Message"
    Add-Content -Path $SupervisorLog -Value $line -Encoding UTF8
    Write-Host $line
}

if (-not (Test-Path $EnvFile)) {
    throw "Missing $EnvFile. Run .\offchain\scripts\init-keys.ps1 first."
}

# Enforce single supervisor instance
if (Test-Path $PidFile) {
    $oldPidRaw = (Get-Content -Raw $PidFile -ErrorAction SilentlyContinue).Trim()
    if ($oldPidRaw -match '^\d+$') {
        $existing = Get-Process -Id ([int]$oldPidRaw) -ErrorAction SilentlyContinue
        if ($existing -and $existing.ProcessName -match 'powershell|pwsh') {
            Write-SupLog "WARN" "Supervisor already running with PID $oldPidRaw. Exiting duplicate instance."
            return
        }
    }
}
Set-Content -Path $PidFile -Value "$PID" -Encoding Ascii

# Ensure binaries exist
if (-not (Test-Path (Join-Path $BinDir "astro-signer.exe")) -or -not (Test-Path (Join-Path $BinDir "astro-bolt.exe"))) {
    & (Join-Path $ScriptsDir "build-offchain.ps1")
}

# Load node.env into current process scope (inherited by children, never passed via CLI)
$nodeCfg = @{}
foreach ($rawLine in Get-Content -Path $EnvFile) {
    $line = $rawLine.Trim()
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith("#")) { continue }
    $eqIdx = $line.IndexOf("=")
    if ($eqIdx -lt 1) { continue }
    $k = $line.Substring(0, $eqIdx).Trim()
    $v = $line.Substring($eqIdx + 1).Trim()
    $nodeCfg[$k] = $v
    [System.Environment]::SetEnvironmentVariable($k, $v, "Process")
}

function Resolve-HealthUrl {
    param([string]$ListenVal, [string]$DefaultAddr)
    $addr = if ([string]::IsNullOrWhiteSpace($ListenVal)) { $DefaultAddr } else { $ListenVal.Trim() }
    if ($addr.StartsWith(":")) { $addr = "127.0.0.1$addr" }
    elseif ($addr.StartsWith("0.0.0.0:")) { $addr = "127.0.0.1:" + $addr.Substring(8) }
    return "http://$addr/health"
}

$services = @()
if ($Mode -eq "all") {
    $services += @{
        Name        = "astro-aggregator"
        Exe         = (Join-Path $BinDir "astro-aggregator.exe")
        Args        = @()
        HealthUrl   = Resolve-HealthUrl $nodeCfg["ASTRO_AGG_LISTEN"] "127.0.0.1:8080"
        MaxUnhealth = 4
    }
}
if ($Mode -in @("signer-bolt", "all", "signer")) {
    $services += @{
        Name        = "astro-signer"
        Exe         = (Join-Path $BinDir "astro-signer.exe")
        Args        = @()
        HealthUrl   = Resolve-HealthUrl $nodeCfg["ASTRO_SIGNER_LISTEN"] "127.0.0.1:8081"
        MaxUnhealth = 4
    }
}
if ($Mode -in @("signer-bolt", "all", "bolt")) {
    $services += @{
        Name        = "astro-bolt"
        Exe         = (Join-Path $BinDir "astro-bolt.exe")
        Args        = @()
        HealthUrl   = Resolve-HealthUrl $nodeCfg["ASTRO_BOLT_LISTEN"] "127.0.0.1:8090"
        MaxUnhealth = 4
    }
}

function Resolve-CloudflaredExe {
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { return $cmd.Source }
    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} "cloudflared\cloudflared.exe"),
        (Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe"),
        (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\cloudflared.exe")
    )
    foreach ($c in $candidates) {
        if (-not [string]::IsNullOrWhiteSpace($c) -and (Test-Path $c)) {
            return $c
        }
    }
    return $null
}

$tokenFile = Join-Path (Join-Path $DataDir "secrets") "cloudflare.token"
if ($WithTunnel -and (Test-Path $tokenFile)) {
    $cfExe = Resolve-CloudflaredExe
    if ($cfExe) {
        $cfToken = (Get-Content -Raw $tokenFile).Trim()
        if (-not [string]::IsNullOrWhiteSpace($cfToken)) {
            [System.Environment]::SetEnvironmentVariable("TUNNEL_TOKEN", $cfToken, "Process")
            $cfToken = $null
            $services += @{
                Name        = "cloudflared"
                Exe         = $cfExe
                Args        = @("tunnel", "run")
                HealthUrl   = $null
                MaxUnhealth = 4
            }
        }
    } else {
        Write-SupLog "WARN" "-WithTunnel requested but cloudflared is not installed."
    }
}

$states = @{}
foreach ($svc in $services) {
    $states[$svc.Name] = @{
        Spec          = $svc
        Process       = $null
        StartedAt     = [DateTime]::MinValue
        FailStreak    = 0
        UnhealthyCnt  = 0
        NextRetryAt   = [DateTime]::MinValue
    }
}

function Save-ChildPids {
    $map = @{}
    foreach ($name in $states.Keys) {
        $p = $states[$name].Process
        if ($p -and (-not $p.HasExited)) {
            $map[$name] = $p.Id
        }
    }
    $map | ConvertTo-Json | Set-Content -Path $ChildPidsFile -Encoding UTF8
}

function Start-ManagedService {
    param([string]$Name)
    $st = $states[$Name]
    $spec = $st.Spec
    if (-not (Test-Path $spec.Exe)) {
        Write-SupLog "ERROR" "Missing executable $($spec.Exe)"
        return
    }
    $day = (Get-Date).ToString("yyyy-MM-dd")
    $stdoutLog = Join-Path $LogsDir "$Name-$day.out.log"
    $stderrLog = Join-Path $LogsDir "$Name-$day.err.log"

    $psi = @{
        FilePath               = $spec.Exe
        WorkingDirectory       = $OffchainDir
        RedirectStandardOutput = $stdoutLog
        RedirectStandardError  = $stderrLog
        WindowStyle            = "Hidden"
        PassThru               = $true
    }
    if ($spec.Args.Count -gt 0) {
        $psi.ArgumentList = $spec.Args
    }

    $proc = Start-Process @psi
    $st.Process = $proc
    $st.StartedAt = Get-Date
    $st.UnhealthyCnt = 0
    Write-SupLog "INFO" "Started $Name (PID=$($proc.Id))"
    Save-ChildPids
}

function Stop-AllManagedServices {
    foreach ($name in $states.Keys) {
        $p = $states[$name].Process
        if ($p -and (-not $p.HasExited)) {
            try {
                Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
                Write-SupLog "INFO" "Stopped $name (PID=$($p.Id))"
            } catch {}
        }
    }
    Remove-Item -Path $ChildPidsFile -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
}

function Test-LocalHealth {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return $true }
    try {
        $resp = Invoke-WebRequest -Uri $Url -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

$backoffStepsSec = @(2, 5, 15, 30)
Write-SupLog "INFO" "Supervisor started (Mode=$Mode, Services=$($services.Count), DataDir=$DataDir)"

try {
    foreach ($svc in $services) {
        Start-ManagedService -Name $svc.Name
    }

    while ($true) {
        Start-Sleep -Seconds 5
        $now = Get-Date

        foreach ($svc in $services) {
            $name = $svc.Name
            $st = $states[$name]
            $proc = $st.Process

            if ($null -eq $proc -or $proc.HasExited) {
                $exitCode = if ($proc) { $proc.ExitCode } else { -1 }
                if ($now -lt $st.NextRetryAt) { continue }

                $ranSec = ($now - $st.StartedAt).TotalSeconds
                if ($ranSec -ge 60) {
                    $st.FailStreak = 0
                } else {
                    $st.FailStreak++
                }
                $delayIdx = [Math]::Min($st.FailStreak, $backoffStepsSec.Count - 1)
                $delaySec = $backoffStepsSec[$delayIdx]
                Write-SupLog "WARN" "$name exited (code=$exitCode after $([int]$ranSec)s). Restarting in ${delaySec}s..."
                Start-Sleep -Seconds $delaySec
                Start-ManagedService -Name $name
                $st.NextRetryAt = (Get-Date).AddSeconds(2)
                continue
            }

            # Reset fail streak once healthy for >60s
            if ((($now - $st.StartedAt).TotalSeconds -ge 60) -and ($st.FailStreak -gt 0)) {
                $st.FailStreak = 0
            }

            if (-not [string]::IsNullOrWhiteSpace($svc.HealthUrl)) {
                $gracePassed = (($now - $st.StartedAt).TotalSeconds -ge 15)
                if ($gracePassed) {
                    if (Test-LocalHealth -Url $svc.HealthUrl) {
                        $st.UnhealthyCnt = 0
                    } else {
                        $st.UnhealthyCnt++
                        if ($st.UnhealthyCnt -ge $svc.MaxUnhealth) {
                            Write-SupLog "WARN" "$name failed $($st.UnhealthyCnt) health probes at $($svc.HealthUrl). Recycling process..."
                            try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {}
                            Start-Sleep -Seconds 2
                            Start-ManagedService -Name $name
                        }
                    }
                }
            }
        }
    }
}
finally {
    Stop-AllManagedServices
}
