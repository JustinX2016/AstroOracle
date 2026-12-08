#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [string]$TaskName = "AstroOracle-Validator-24x7"
)

$ErrorActionPreference = "Continue"
$PidFile = Join-Path $DataDir "supervisor.pid"
$PubFile = Join-Path (Join-Path $DataDir "secrets") "signer.pub"
$SupervisorLog = Join-Path (Join-Path $DataDir "logs") "supervisor.log"

Write-Host "=== AstroOracle Windows 24/7 Validator Status ===" -ForegroundColor Cyan

# Scheduled task state
$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
    $info = Get-ScheduledTaskInfo -TaskName $TaskName -ErrorAction SilentlyContinue
    Write-Host ("Scheduled Task : {0} (State={1}, LastResult={2})" -f $TaskName, $task.State, $info.LastTaskResult)
} else {
    Write-Host "Scheduled Task : Not installed"
}

# Supervisor PID
if (Test-Path $PidFile) {
    $supPid = (Get-Content -Raw $PidFile).Trim()
    $supProc = if ($supPid -match '^\d+$') { Get-Process -Id ([int]$supPid) -ErrorAction SilentlyContinue } else { $null }
    if ($supProc) {
        Write-Host ("Supervisor     : RUNNING (PID={0})" -f $supPid) -ForegroundColor Green
    } else {
        Write-Host ("Supervisor     : STALE PID ({0})" -f $supPid) -ForegroundColor Yellow
    }
} else {
    Write-Host "Supervisor     : Stopped"
}

if (Test-Path $PubFile) {
    Write-Host ("Local Signer   : {0}" -f (Get-Content -Raw $PubFile).Trim())
}

Write-Host ""
Write-Host "--- Local Processes ---" -ForegroundColor Cyan
foreach ($procName in @("astro-signer", "astro-bolt", "astro-aggregator", "cloudflared")) {
    $procs = Get-Process -Name $procName -ErrorAction SilentlyContinue
    if ($procs) {
        foreach ($p in $procs) {
            $memMb = [math]::Round($p.WorkingSet64 / 1MB, 1)
            Write-Host ("  [UP]   {0,-18} PID={1,-7} RAM={2,6:N1} MB" -f $procName, $p.Id, $memMb) -ForegroundColor Green
        }
    } else {
        Write-Host ("  [DOWN] {0,-18}" -f $procName) -ForegroundColor DarkGray
    }
}

Write-Host ""
Write-Host "--- Health Endpoints ---" -ForegroundColor Cyan
$endpoints = @(
    @{ Name = "astro-signer";     Url = "http://127.0.0.1:8081/health" },
    @{ Name = "astro-bolt";       Url = "http://127.0.0.1:8090/health" },
    @{ Name = "astro-aggregator"; Url = "http://127.0.0.1:8080/health" }
)
foreach ($ep in $endpoints) {
    try {
        $json = Invoke-RestMethod -Uri $ep.Url -TimeoutSec 2 -ErrorAction Stop
        $extra = @()
        if ($json.chain_id) { $extra += "chain=$($json.chain_id)" }
        if ($null -ne $json.active_feeds) { $extra += "feeds=$($json.active_feeds)" }
        if ($null -ne $json.latest_seq) { $extra += "seq=$($json.latest_seq)" }
        if ($null -ne $json.subscribers) { $extra += "subs=$($json.subscribers)" }
        if ($json.pub_key_hex) { $extra += "pub=$($json.pub_key_hex.Substring(0,12))..." }
        Write-Host ("  [200]  {0,-18} {1}" -f $ep.Name, ($extra -join "  ")) -ForegroundColor Green
    } catch {
        Write-Host ("  [OFF]  {0,-18} ({1})" -f $ep.Name, $ep.Url) -ForegroundColor DarkGray
    }
}

if (Test-Path $SupervisorLog) {
    Write-Host ""
    Write-Host "--- Recent Supervisor Logs ---" -ForegroundColor Cyan
    Get-Content -Path $SupervisorLog -Tail 10
}
