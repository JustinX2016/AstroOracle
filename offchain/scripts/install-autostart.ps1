#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet("signer-bolt", "all", "signer", "bolt")]
    [string]$Mode = "signer-bolt",
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA "AstroOracle"),
    [string]$TaskName = "AstroOracle-Validator-24x7",
    [switch]$WithTunnel,
    [switch]$DisableSleep,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$ScriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SupervisorScript = Join-Path $ScriptsDir "supervisor.ps1"

if ($Uninstall) {
    $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existing) {
        & (Join-Path $ScriptsDir "stop.ps1") -DataDir $DataDir
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "[OK] Unregistered Windows Scheduled Task '$TaskName'." -ForegroundColor Green
    } else {
        Write-Host "Task '$TaskName' is not currently registered." -ForegroundColor Yellow
    }
    return
}

$EnvFile = Join-Path $DataDir "node.env"
if (-not (Test-Path $EnvFile)) {
    throw "Missing $EnvFile. Run .\offchain\scripts\init-keys.ps1 first."
}

if ($DisableSleep) {
    Write-Host "Disabling Windows AC Sleep & Hibernate timeouts..." -ForegroundColor Cyan
    & powercfg /change standby-timeout-ac 0 | Out-Null
    & powercfg /change hibernate-timeout-ac 0 | Out-Null
}

# Stop existing managed supervisor/daemons cleanly so new mode/tunnel flags take effect immediately
& (Join-Path $ScriptsDir "stop.ps1") -DataDir $DataDir -TaskName $TaskName

$argParts = @(
    "-NoProfile",
    "-ExecutionPolicy Bypass",
    "-WindowStyle Hidden",
    "-File `"$SupervisorScript`"",
    "-Mode $Mode",
    "-DataDir `"$DataDir`""
)
if ($WithTunnel) {
    $argParts += "-WithTunnel"
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument ($argParts -join " ") -WorkingDirectory (Split-Path -Parent $ScriptsDir)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "AstroOracle 24/7 Local Validator (Signer + Bolt WS + Auto-Restart)" `
    -Force | Out-Null

Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 3

Write-Host "[OK] Scheduled Task '$TaskName' registered and started (Mode=$Mode)." -ForegroundColor Green
& (Join-Path $ScriptsDir "status.ps1") -DataDir $DataDir -TaskName $TaskName
