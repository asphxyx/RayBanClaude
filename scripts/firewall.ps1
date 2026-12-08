# Lets the iPhone reach the channel server over Tailscale - and nothing else.
# Inbound, TCP port 18790, only to this PC's Tailscale address, only from Tailscale addresses
# (100.64.0.0/10). No port forwarding, nothing on Wi-Fi/Ethernet, nothing public.
#
#   Add:     right-click firewall.cmd -> Run as administrator
#            Adds our rules: one for the port, and one with the same limits for each bun.exe found
#            on this PC. Windows shows its "Windows Security" popup only for a program it has no
#            rule for, so with the bun.exe rule in place the popup should not come back.
#            Order matters, so that "add" can never leave you without a rule:
#              1. create the new rules under a temporary name ("... (new)"),
#              2. check that they exist,
#              3. only then remove our old rules,
#              4. rename the new ones,
#              5. remove the inbound rules for bun.exe that Windows created by itself from the
#                 popup (Allow or Block - a Block rule would beat our Allow rule, an Allow rule
#                 would open Bun on every network of that profile) and list them.
#            If a step fails, the script stops, says which rules exist right now and what to run.
#            The rules are limited by address (LocalAddress = Tailscale address), not by network
#            adapter: -InterfaceAlias has failed with "The handle is invalid" on this PC.
#   Remove:  firewall.cmd remove   (as administrator) - removes only our own rules
#   Status:  firewall.cmd status   - prints every inbound rule touching bun.exe or the port.
#            Works without administrator: it reads the rules through the firewall's COM interface.
#            (The Get-NetFirewall*Filter cmdlets fail with "Access is denied" when not elevated,
#            which this script used to swallow and report as "no rule".)
param([ValidateSet('add', 'remove', 'status')][string]$Action = 'add', [int]$Port = 18790)

$ErrorActionPreference = 'Stop'
$ruleName = 'RayBanClaude (Tailscale only)'
$bunRulePrefix = "$ruleName - bun.exe"
$tempSuffix = ' (new)'
$ruleDescription = 'iPhone app -> Claude Code channel, Tailscale only'
$tailscaleAdapter = 'Tailscale'
$tailscaleRange = '100.64.0.0/10'
$tailscaleAddressPattern = '100.*'
$bunProgram = '*\bun.exe'
$anyAddress = '*'
# Firewall programs that filter after Windows Firewall and block inbound connections by default
$otherFirewalls = [ordered]@{ PortmasterCore = 'Portmaster' }

# Values of the firewall COM interface (HNetCfg.FwPolicy2)
$comInbound = 1
$comAllow = 1
$comProfiles = [ordered]@{ Domain = 1; Private = 2; Public = 4 }
$comAllProfiles = 0x7fffffff

# Ours: the port rule, the bun.exe rules, and any of them still carrying the temporary name
function Test-OurRule([string]$name) { $name -like "$ruleName*" }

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
    "      to: $($rule.LocalAddresses)  adapter: $(@($rule.Interfaces) -join ',')  from: $($rule.RemoteAddresses)"
}

# This PC's Tailscale address, or nothing while Tailscale is not up. Readable without administrator.
function Get-TailscaleAddress {
    Get-NetIPAddress -InterfaceAlias $tailscaleAdapter -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -like $tailscaleAddressPattern } |
        Select-Object -First 1 -ExpandProperty IPAddress
}

# Does a rule (COM object) cover connections to this Tailscale address?
function Test-CoversAddress($rule, [string]$address) {
    $rule.LocalAddresses -eq $anyAddress -or $rule.LocalAddresses -like "$address*"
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

function Write-OtherFirewallNote {
    $otherFirewalls.Keys | Where-Object { (Get-Service -Name $_ -ErrorAction SilentlyContinue).Status -eq 'Running' } | ForEach-Object {
        Write-Host ''
        Write-Host "Note: $($otherFirewalls[$_]) is running. It filters after Windows Firewall and blocks incoming"
        Write-Host '      connections unless bun.exe has an exception there. The rules above cannot change that.'
        Write-Host '      The SELF-CHECK line of start-glasses.cmd (and the dashboard) says whether a connection gets through.'
    }
}

# Printed whenever a step fails: exactly which of our rules exist at this moment
function Write-FirewallState {
    Write-Host ''
    Write-Host 'State of the firewall right now (our rules):'
    try { $ours = @(Get-RelevantRules | Where-Object { Test-OurRule $_.Name }) }
    catch {
        Write-Host "  could not be read: $($_.Exception.Message)"
        Write-Host '  Run firewall-status.cmd to see it.'
        return
    }
    if ($ours.Count -eq 0) { Write-Host '  NONE. Without a rule the phone cannot connect.' }
    $ours | ForEach-Object { Write-Host (Format-Rule $_) }
}

function Stop-WithState([string]$step, $problem, [string[]]$whatNow) {
    Write-Host ''
    Write-Host "FAILED at: $step"
    Write-Host "  Windows said: $($problem.Exception.Message)"
    Write-FirewallState
    Write-Host ''
    Write-Host 'What to do:'
    $whatNow | ForEach-Object { Write-Host "  $_" }
    exit 1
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
    $address = Get-TailscaleAddress
    $ours = @($rules | Where-Object { (Test-OurRule $_.Name) -and $_.Enabled -and $_.Action -eq $comAllow })
    $oursHere = @($ours | Where-Object { -not $address -or (Test-CoversAddress $_ $address) })
    $foreign = @($rules | Where-Object { -not (Test-OurRule $_.Name) -and $_.Enabled })
    $blocking = @($foreign | Where-Object { $_.Action -ne $comAllow })
    if ($blocking.Count -gt 0) {
        Write-Host 'Verdict: BLOCKED. A Block rule above beats our Allow rule, so the phone cannot connect.'
        Write-Host '         Right-click firewall.cmd and choose "Run as administrator" to clear it.'
    } elseif ($ours.Count -eq 0) {
        Write-Host "Verdict: our rule '$ruleName' is missing. Right-click firewall.cmd and choose `"Run as administrator`"."
    } elseif ($oursHere.Count -eq 0) {
        Write-Host "Verdict: our rule is for another address than this PC's Tailscale address now ($address)."
        Write-Host '         Right-click firewall.cmd and choose "Run as administrator" to renew it.'
    } elseif ($foreign.Count -gt 0) {
        Write-Host 'Verdict: the phone can connect, but a rule above that is not ours opens more than needed.'
        Write-Host '         Right-click firewall.cmd and choose "Run as administrator" to clear it.'
    } else {
        Write-Host 'Verdict: OK. Only our Tailscale-only rules are in place.'
    }
    Write-OtherFirewallNote
    exit 0
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host 'This needs administrator rights: right-click firewall.cmd and choose "Run as administrator".'
    exit 1
}

# Our own rules as they are before this run (elevated from here on, so the NetSecurity cmdlets work).
# Remembered by their unique ID, so later steps remove exactly these and never a rule made in this run.
try { $oldIds = @(Get-NetFirewallRule | Where-Object { Test-OurRule $_.DisplayName } | ForEach-Object { $_.Name }) }
catch { Stop-WithState 'reading the existing rules' $_ @('Nothing was changed.', 'Restart Windows, then run firewall.cmd as administrator again.') }

if ($Action -eq 'remove') {
    try { $oldIds | ForEach-Object { Remove-NetFirewallRule -Name $_ } }
    catch { Stop-WithState 'removing our rules' $_ @('Some of our rules may be left (listed above). Restart Windows, then run "firewall.cmd remove" as administrator again.') }
    Write-Host "Firewall rules '$ruleName' removed ($($oldIds.Count)). Nothing else was touched."
    exit 0
}

$address = Get-TailscaleAddress
if (-not $address) {
    Write-Host 'No Tailscale address found - install Tailscale, sign in, then run firewall.cmd again.'
    Write-Host "Nothing was changed: $($oldIds.Count) of our rules were in place before and still are."
    exit 1
}

$bunPaths = @(Get-BunPaths)
$wanted = @(@{ Name = $ruleName; Program = '' }) + @($bunPaths | ForEach-Object { @{ Name = "$bunRulePrefix ($_)"; Program = $_ } })
$byHand = "New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -LocalAddress $address -RemoteAddress $tailscaleRange"

# Step 1: create the new rules next to the old ones, under a temporary name. Nothing is removed yet.
$created = @()
try {
    $wanted | ForEach-Object {
        $params = @{
            DisplayName = "$($_.Name)$tempSuffix"; Description = $ruleDescription
            Direction = 'Inbound'; Action = 'Allow'; Protocol = 'TCP'; LocalPort = $Port
            LocalAddress = $address; RemoteAddress = $tailscaleRange
        }
        if ($_.Program) { $params.Program = $_.Program }
        $rule = New-NetFirewallRule @params
        $created += @{ Id = $rule.Name; Name = $_.Name }
    }
} catch {
    $problem = $_
    # Take back the half-made new rules; the old ones were never touched
    $created | ForEach-Object { try { Remove-NetFirewallRule -Name $_.Id } catch { Write-Host "  (could not take back '$($_.Name)$tempSuffix' - harmless, the next run removes it)" } }
    Stop-WithState 'creating the new rules' $problem @(
        "Nothing was removed: the $($oldIds.Count) rule(s) you had before this run are still in place."
        'Restart Windows (the firewall service can get stuck after this error), then run firewall.cmd as administrator again.'
        'If you have no rule at all and need one now, this adds the port rule by hand (administrator PowerShell):'
        "  $byHand"
    )
}

# Step 2: the new rules must really be there and switched on before anything old goes away
try {
    $created | ForEach-Object {
        $check = Get-NetFirewallRule -Name $_.Id
        if ("$($check.Enabled)" -ne 'True') { throw "The new rule '$($_.Name)' exists but is not enabled." }
    }
} catch {
    Stop-WithState 'checking the new rules' $_ @(
        "Nothing was removed: the $($oldIds.Count) rule(s) you had before this run are still in place."
        'Run firewall.cmd as administrator again; it cleans up any rule named "... (new)".'
    )
}

# Step 3: only now remove the old rules
try { $oldIds | ForEach-Object { Remove-NetFirewallRule -Name $_ } }
catch {
    Stop-WithState 'removing the old rules' $_ @(
        'The new rules are active (named "... (new)"), so the phone can connect. Some old rules are still there too; that is harmless.'
        'To tidy up, restart Windows and run firewall.cmd as administrator again.'
    )
}

# Step 4: give the new rules their final names
try { $created | ForEach-Object { Set-NetFirewallRule -Name $_.Id -NewDisplayName $_.Name } }
catch {
    Stop-WithState 'renaming the new rules' $_ @(
        'The new rules are active, so the phone can connect; some still carry the temporary name "... (new)". That is harmless.'
        'To tidy up, run firewall.cmd as administrator again.'
    )
}
Write-Host "Firewall rule '$ruleName' is in place: TCP $Port, to $address only, from $tailscaleRange only."
$bunPaths | ForEach-Object { Write-Host "Same rule is in place for the program $_" }
if ($bunPaths.Count -eq 0) {
    Write-Host 'bun.exe was not found, so no program rule was added. Install Bun, then run firewall.cmd again.'
}
if ($oldIds.Count -gt 0) { Write-Host "Replaced $($oldIds.Count) older rule(s) of ours." }

# Step 5: inbound rules Windows made for bun.exe from its popup. Ours are in place by now.
try {
    $stale = @(Get-NetFirewallApplicationFilter | Where-Object { $_.Program -like $bunProgram } |
        ForEach-Object { Get-NetFirewallRule -AssociatedNetFirewallApplicationFilter $_ } |
        Where-Object { $_.Direction -eq 'Inbound' -and -not (Test-OurRule $_.DisplayName) })
    if ($stale.Count -gt 0) {
        Write-Host 'Removing these rules Windows had created for bun.exe:'
        $stale | ForEach-Object { Write-Host "  [$($_.Action)] $($_.DisplayName)  profile: $($_.Profile)" }
        $stale | Remove-NetFirewallRule
    } else {
        Write-Host 'No leftover Windows rules for bun.exe found.'
    }
} catch {
    Stop-WithState 'removing the rules Windows created for bun.exe' $_ @(
        'Our rules are in place. A leftover Windows rule for bun.exe may remain: a Block one cuts the phone off, an Allow one opens more than needed.'
        'Run firewall-status.cmd to see the verdict, and firewall.cmd as administrator again to retry.'
    )
}

Write-Host ''
Write-Host 'The "Windows Security" popup for Bun should not appear any more.'
Write-Host 'If it does (for example after Bun moved to a new folder): whichever button you click, Windows'
Write-Host 'creates its own bun.exe rules. Cancel creates Block rules, which beat our rule and cut the'
Write-Host 'phone off. So afterwards run firewall.cmd as administrator again - it clears them.'
Write-Host 'If the Tailscale address of this PC ever changes, run firewall.cmd again as well.'
Write-OtherFirewallNote
