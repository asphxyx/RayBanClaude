# Lets the iPhone reach the channel server over Tailscale - and nothing else.
# One inbound rule: TCP port 18790, only on the Tailscale network adapter, only from Tailscale
# addresses (100.64.0.0/10). No port forwarding, nothing on Wi-Fi/Ethernet, nothing public.
#
#   Add:     right-click firewall.cmd -> Run as administrator
#            Also removes the inbound rules for bun.exe that Windows created by itself from the
#            "Windows Security" popup (Allow or Block - a Block rule would beat our Allow rule,
#            an Allow rule would open Bun on every network of that profile). Lists what it removed.
#   Remove:  firewall.cmd remove   (as administrator) - removes only our own rule
#   Status:  firewall.cmd status   - prints every inbound rule touching bun.exe or the port
param([ValidateSet('add', 'remove', 'status')][string]$Action = 'add', [int]$Port = 18790)

$ErrorActionPreference = 'Stop'
$ruleName = 'RayBanClaude (Tailscale only)'
$tailscaleAdapter = 'Tailscale'
$tailscaleRange = '100.64.0.0/10'
$bunProgram = '*\bun.exe'

# Inbound rules whose program is bun.exe (never our own rule, which names no program)
function Get-BunRules {
    Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
        Where-Object { $_.Program -like $bunProgram } |
        ForEach-Object { Get-NetFirewallRule -AssociatedNetFirewallApplicationFilter $_ -ErrorAction SilentlyContinue } |
        Where-Object { $_.Direction -eq 'Inbound' -and $_.DisplayName -ne $ruleName }
}

# Inbound rules that name the port
function Get-PortRules {
    Get-NetFirewallPortFilter -ErrorAction SilentlyContinue |
        Where-Object { @($_.LocalPort) -contains "$Port" } |
        ForEach-Object { Get-NetFirewallRule -AssociatedNetFirewallPortFilter $_ -ErrorAction SilentlyContinue } |
        Where-Object { $_.Direction -eq 'Inbound' }
}

function Format-Rule($rule) {
    $app = ($rule | Get-NetFirewallApplicationFilter).Program
    $portFilter = $rule | Get-NetFirewallPortFilter
    $address = ($rule | Get-NetFirewallAddressFilter).RemoteAddress -join ','
    $adapter = ($rule | Get-NetFirewallInterfaceFilter).InterfaceAlias -join ','
    "  [$($rule.Action)] $($rule.DisplayName)`n" +
    "      enabled: $($rule.Enabled)  profile: $($rule.Profile)  protocol: $($portFilter.Protocol)  port: $($portFilter.LocalPort -join ',')`n" +
    "      program: $app`n" +
    "      adapter: $adapter  from: $address"
}

if ($Action -eq 'status') {
    $rules = @(@(Get-BunRules) + @(Get-PortRules) | Sort-Object -Property Name -Unique)
    if ($rules.Count -eq 0) {
        Write-Host "No inbound firewall rule touches bun.exe or port $Port."
        Write-Host 'The phone cannot reach the PC yet: right-click firewall.cmd and choose "Run as administrator".'
        exit 0
    }
    Write-Host "Inbound firewall rules touching bun.exe or port ${Port}:"
    $rules | ForEach-Object { Write-Host (Format-Rule $_) }
    exit 0
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host 'This needs administrator rights: right-click firewall.cmd and choose "Run as administrator".'
    exit 1
}

Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if ($Action -eq 'remove') {
    Write-Host "Firewall rule '$ruleName' removed. Nothing else was touched."
    exit 0
}
if (-not (Get-NetAdapter -Name $tailscaleAdapter -ErrorAction SilentlyContinue)) {
    Write-Host 'No Tailscale network adapter found - install and sign in to Tailscale first.'
    exit 1
}

$stale = @(Get-BunRules)
if ($stale.Count -gt 0) {
    Write-Host 'Removed these rules Windows had created for bun.exe:'
    $stale | ForEach-Object { Write-Host (Format-Rule $_) }
    $stale | Remove-NetFirewallRule
} else {
    Write-Host 'No leftover Windows rules for bun.exe found.'
}

New-NetFirewallRule -DisplayName $ruleName -Description 'iPhone app -> Claude Code channel, Tailscale only' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
    -InterfaceAlias $tailscaleAdapter -RemoteAddress $tailscaleRange | Out-Null
Write-Host "Firewall rule '$ruleName' added: TCP $Port, Tailscale adapter only, from $tailscaleRange only."
Write-Host 'If Windows shows the "Windows Security" popup for Bun again, choose Cancel - this rule is all the phone needs.'
