# Lets the iPhone reach the channel server over Tailscale - and nothing else.
# Inbound, TCP port 18790, only on the Tailscale network adapter, only from Tailscale addresses
# (100.64.0.0/10). No port forwarding, nothing on Wi-Fi/Ethernet, nothing public.
#
#   Add:     right-click firewall.cmd -> Run as administrator
#            Removes the inbound rules for bun.exe that Windows created by itself from the
#            "Windows Security" popup (Allow or Block - a Block rule would beat our Allow rule,
#            an Allow rule would open Bun on every network of that profile) and lists them.
#            Then adds our rules: one for the port, and one with the same limits for each bun.exe
#            found on this PC. Windows shows its popup only for a program it has no rule for, so
#            with the bun.exe rule in place the popup should not come back.
#   Remove:  firewall.cmd remove   (as administrator) - removes only our own rules
#   Status:  firewall.cmd status   - prints every inbound rule touching bun.exe or the port.
#            Works without administrator: it reads the rules through the firewall's COM interface.
#            (The Get-NetFirewall*Filter cmdlets fail with "Access is denied" when not elevated,
#            which this script used to swallow and report as "no rule".)
param([ValidateSet('add', 'remove', 'status')][string]$Action = 'add', [int]$Port = 18790)

$ErrorActionPreference = 'Stop'
$ruleName = 'RayBanClaude (Tailscale only)'
$bunRulePrefix = "$ruleName - bun.exe"
$ruleDescription = 'iPhone app -> Claude Code channel, Tailscale only'
$tailscaleAdapter = 'Tailscale'
$tailscaleRange = '100.64.0.0/10'
$bunProgram = '*\bun.exe'

# Values of the firewall COM interface (HNetCfg.FwPolicy2)
$comInbound = 1
$comAllow = 1
$comProfiles = [ordered]@{ Domain = 1; Private = 2; Public = 4 }
$comAllProfiles = 0x7fffffff

function Test-OurRule([string]$name) { $name -eq $ruleName -or $name -like "$bunRulePrefix*" }

function Test-PortListed([string]$localPorts) {
    @($localPorts -split ',' | ForEach-Object { $_.Trim() }) -contains "$Port"
}

# Every inbound rule touching bun.exe or the port. Readable without administrator.
function Get-RelevantRules {
    $policy = New-Object -ComObject HNetCfg.FwPolicy2
    @($policy.Rules | Where-Object {
        $_.Direction -eq $comInbound -and (($_.ApplicationName -like $bunProgram) -or (Test-PortListed $_.LocalPorts))
    })
}

function Format-Profiles([int]$mask) {
    if ($mask -eq $comAllProfiles) { return 'Any' }
    ($comProfiles.Keys | Where-Object { $mask -band $comProfiles[$_] }) -join ', '
}

function Get-ActionName($rule) { if ($rule.Action -eq $comAllow) { 'Allow' } else { 'Block' } }

function Format-Rule($rule) {
    $protocol = switch ($rule.Protocol) { 6 { 'TCP' } 17 { 'UDP' } 256 { 'Any' } default { $rule.Protocol } }
    "  [$(Get-ActionName $rule)] $($rule.Name)`n" +
    "      enabled: $($rule.Enabled)  profile: $(Format-Profiles $rule.Profiles)  protocol: $protocol  port: $($rule.LocalPorts)`n" +
    "      program: $($rule.ApplicationName)`n" +
    "      adapter: $(@($rule.Interfaces) -join ',')  from: $($rule.RemoteAddresses)"
}

# Every bun.exe this user can start: the script pre-creates a rule for each
function Get-BunPaths {
    $candidates = @(
        (Get-Command bun -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
        (Join-Path $env:USERPROFILE '.bun\bin\bun.exe')
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\bun.exe')
        (Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Oven-sh.Bun_*\*\bun.exe') -ErrorAction SilentlyContinue |
            ForEach-Object { $_.FullName })
    )
    $candidates | Where-Object { $_ -and (Test-Path $_) } | ForEach-Object {
        # The firewall matches the real file, not a WinGet link pointing at it
        $item = Get-Item $_
        if ($item.LinkType -and $item.Target) { @($item.Target)[0] } else { $item.FullName }
    } | Where-Object { $_ -like $bunProgram -and (Test-Path $_) } | Sort-Object -Unique
}

if ($Action -eq 'status') {
    try { $rules = Get-RelevantRules }
    catch {
        Write-Host "Could not read the firewall rules: $($_.Exception.Message)"
        Write-Host 'Right-click firewall-status.cmd and choose "Run as administrator" to try again with full rights.'
        exit 1
    }
    if ($rules.Count -eq 0) {
        Write-Host "No inbound firewall rule touches bun.exe or port $Port."
        Write-Host 'The phone cannot reach the PC yet: right-click firewall.cmd and choose "Run as administrator".'
        exit 0
    }
    Write-Host "Inbound firewall rules touching bun.exe or port ${Port}:"
    $rules | ForEach-Object { Write-Host (Format-Rule $_) }
    Write-Host ''
    $ours = @($rules | Where-Object { (Test-OurRule $_.Name) -and $_.Enabled -and $_.Action -eq $comAllow })
    $foreign = @($rules | Where-Object { -not (Test-OurRule $_.Name) -and $_.Enabled })
    $blocking = @($foreign | Where-Object { $_.Action -ne $comAllow })
    if ($blocking.Count -gt 0) {
        Write-Host 'Verdict: BLOCKED. A Block rule above beats our Allow rule, so the phone cannot connect.'
        Write-Host '         Right-click firewall.cmd and choose "Run as administrator" to clear it.'
    } elseif ($ours.Count -eq 0) {
        Write-Host "Verdict: our rule '$ruleName' is missing. Right-click firewall.cmd and choose `"Run as administrator`"."
    } elseif ($foreign.Count -gt 0) {
        Write-Host 'Verdict: the phone can connect, but a rule above that is not ours opens more than needed.'
        Write-Host '         Right-click firewall.cmd and choose "Run as administrator" to clear it.'
    } else {
        Write-Host 'Verdict: OK. Only our Tailscale-only rules are in place.'
    }
    exit 0
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host 'This needs administrator rights: right-click firewall.cmd and choose "Run as administrator".'
    exit 1
}

# Our own rules, old and new (elevated from here on, so the NetSecurity cmdlets work)
Get-NetFirewallRule | Where-Object { Test-OurRule $_.DisplayName } | Remove-NetFirewallRule
if ($Action -eq 'remove') {
    Write-Host "Firewall rules '$ruleName' removed. Nothing else was touched."
    exit 0
}
if (-not (Get-NetAdapter -Name $tailscaleAdapter -ErrorAction SilentlyContinue)) {
    Write-Host 'No Tailscale network adapter found - install and sign in to Tailscale first.'
    exit 1
}

# Inbound rules Windows made for bun.exe (ours were removed just above)
$stale = @(Get-NetFirewallApplicationFilter | Where-Object { $_.Program -like $bunProgram } |
    ForEach-Object { Get-NetFirewallRule -AssociatedNetFirewallApplicationFilter $_ } |
    Where-Object { $_.Direction -eq 'Inbound' })
if ($stale.Count -gt 0) {
    Write-Host 'Removed these rules Windows had created for bun.exe:'
    $stale | ForEach-Object { Write-Host "  [$($_.Action)] $($_.DisplayName)  profile: $($_.Profile)" }
    $stale | Remove-NetFirewallRule
} else {
    Write-Host 'No leftover Windows rules for bun.exe found.'
}

New-NetFirewallRule -DisplayName $ruleName -Description $ruleDescription `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
    -InterfaceAlias $tailscaleAdapter -RemoteAddress $tailscaleRange | Out-Null
Write-Host "Firewall rule '$ruleName' added: TCP $Port, Tailscale adapter only, from $tailscaleRange only."

# Same limits again, tied to each bun.exe: Windows asks ("Windows Security" popup) only about a
# program it has no rule for, so these keep the popup from appearing at all.
$bunPaths = @(Get-BunPaths)
$bunPaths | ForEach-Object {
    New-NetFirewallRule -DisplayName "$bunRulePrefix ($_)" -Description "$ruleDescription (keeps the Windows Security popup away)" `
        -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Program $_ `
        -InterfaceAlias $tailscaleAdapter -RemoteAddress $tailscaleRange | Out-Null
    Write-Host "Same rule added for the program $_"
}
if ($bunPaths.Count -eq 0) {
    Write-Host 'bun.exe was not found, so no program rule was added. Install Bun, then run firewall.cmd again.'
}

Write-Host ''
Write-Host 'The "Windows Security" popup for Bun should not appear any more.'
Write-Host 'If it does (for example after Bun moved to a new folder): whichever button you click, Windows'
Write-Host 'creates its own bun.exe rules. Cancel creates Block rules, which beat our rule and cut the'
Write-Host 'phone off. So afterwards run firewall.cmd as administrator again - it clears them.'
