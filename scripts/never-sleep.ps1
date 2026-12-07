# Sets the PC to never sleep or hibernate while plugged in - and puts the old values back.
# Only the "plugged in" (AC) values of the active power plan are touched; battery values stay as they are.
param([ValidateSet('on', 'off', 'status')][string]$Action = 'status')

$ErrorActionPreference = 'Stop'
$stateDir = Join-Path $env:LOCALAPPDATA 'RayBanClaude'
$stateFile = Join-Path $stateDir 'sleep-before.json'
$settings = @{ sleep = 'STANDBYIDLE'; hibernate = 'HIBERNATEIDLE' }

# Current "plugged in" timeout of a sleep setting, in seconds (0 = never)
function Get-AcSeconds([string]$setting) {
    $line = powercfg /query SCHEME_CURRENT SUB_SLEEP $setting | Select-String 'Current AC Power Setting Index'
    if (-not $line) { return $null }
    return [Convert]::ToInt32(($line.ToString() -split ':')[1].Trim(), 16)
}

function Set-AcSeconds([string]$setting, [int]$seconds) {
    powercfg /setacvalueindex SCHEME_CURRENT SUB_SLEEP $setting $seconds
}

function Show-Status {
    foreach ($name in $settings.Keys) {
        $seconds = Get-AcSeconds $settings[$name]
        $text = if ($null -eq $seconds) { 'not available on this PC' } elseif ($seconds -eq 0) { 'never' } else { "after $([math]::Round($seconds / 60)) min" }
        Write-Host ("  {0,-10} while plugged in: {1}" -f $name, $text)
    }
}

if ($Action -eq 'on') {
    if (-not (Test-Path $stateFile)) {
        New-Item -ItemType Directory -Force $stateDir | Out-Null
        $before = @{}
        foreach ($name in $settings.Keys) { $before[$name] = Get-AcSeconds $settings[$name] }
        $before | ConvertTo-Json | Out-File -Encoding utf8 $stateFile
    }
    foreach ($name in $settings.Keys) {
        if ($null -ne (Get-AcSeconds $settings[$name])) { Set-AcSeconds $settings[$name] 0 }
    }
    powercfg /setactive SCHEME_CURRENT
    Write-Host 'The PC now stays awake while plugged in. Undo with: never-sleep.cmd off'
} elseif ($Action -eq 'off') {
    if (-not (Test-Path $stateFile)) {
        Write-Host 'Nothing to undo - never-sleep.cmd on was not used (or was already undone).'
    } else {
        $before = Get-Content $stateFile -Raw | ConvertFrom-Json
        foreach ($name in $settings.Keys) {
            $seconds = $before.$name
            if ($null -ne $seconds) { Set-AcSeconds $settings[$name] ([int]$seconds) }
        }
        powercfg /setactive SCHEME_CURRENT
        Remove-Item $stateFile -Confirm:$false
        Write-Host 'Previous sleep settings are back.'
    }
}
Show-Status
