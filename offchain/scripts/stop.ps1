#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [string]$TaskName = "AstroOracle-Validator-24x7"
)

$ErrorActionPreference = "Continue"
$PidFile = Join-Path $DataDir "supervisor.pid"
$ChildPidsFile = Join-Path $DataDir "children.pids.json"

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task -and $task.State -eq "Running") {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Write-Host "Stopped Scheduled Task '$TaskName'." -ForegroundColor Cyan
}

if (Test-Path $PidFile) {
    $supPidRaw = (Get-Content -Raw $PidFile -ErrorAction SilentlyContinue).Trim()
    if ($supPidRaw -match '^\d+$') {
        $p = Get-Process -Id ([int]$supPidRaw) -ErrorAction SilentlyContinue
        if ($p) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
            Write-Host "Stopped supervisor process (PID=$supPidRaw)." -ForegroundColor Green
        }
    }
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
}

if (Test-Path $ChildPidsFile) {
    try {
        $childMap = (Get-Content -Raw $ChildPidsFile | ConvertFrom-Json)
        foreach ($prop in $childMap.PSObject.Properties) {
            $cid = [int]$prop.Value
            $cp = Get-Process -Id $cid -ErrorAction SilentlyContinue
            if ($cp) {
                Stop-Process -Id $cid -Force -ErrorAction SilentlyContinue
                Write-Host "Stopped managed $($prop.Name) (PID=$cid)." -ForegroundColor Green
            }
        }
    } catch {}
    Remove-Item -Path $ChildPidsFile -Force -ErrorAction SilentlyContinue
}

# Cleanup any remaining AstroOracle Go daemons started from this repo
$repoBinPrefix = (Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) "bin")
foreach ($name in @("astro-signer", "astro-bolt", "astro-aggregator", "astro-relayer")) {
    Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
        try {
            if ($_.Path -and $_.Path.StartsWith($repoBinPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
                Write-Host "Cleaned up $name (PID=$($_.Id))." -ForegroundColor Yellow
            }
        } catch {}
    }
}
