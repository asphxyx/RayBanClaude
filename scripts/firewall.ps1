# Lets the iPhone reach the channel server over Tailscale - and nothing else.
# One inbound rule: TCP port 18790, only on the Tailscale network adapter, only from Tailscale
# addresses (100.64.0.0/10). No port forwarding, nothing on Wi-Fi/Ethernet, nothing public.
#
#   Add:     right-click firewall.cmd -> Run as administrator
#   Remove:  firewall.cmd remove   (also as administrator)
param([ValidateSet('add', 'remove')][string]$Action = 'add', [int]$Port = 18790)

$ErrorActionPreference = 'Stop'
$ruleName = 'RayBanClaude (Tailscale only)'
$tailscaleAdapter = 'Tailscale'
$tailscaleRange = '100.64.0.0/10'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host 'This needs administrator rights: right-click firewall.cmd and choose "Run as administrator".'
    exit 1
}

Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if ($Action -eq 'remove') {
    Write-Host "Firewall rule '$ruleName' removed."
    exit 0
}
if (-not (Get-NetAdapter -Name $tailscaleAdapter -ErrorAction SilentlyContinue)) {
    Write-Host 'No Tailscale network adapter found - install and sign in to Tailscale first.'
    exit 1
}
New-NetFirewallRule -DisplayName $ruleName -Description 'iPhone app -> Claude Code channel, Tailscale only' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
    -InterfaceAlias $tailscaleAdapter -RemoteAddress $tailscaleRange | Out-Null
Write-Host "Firewall rule '$ruleName' added: TCP $Port, Tailscale adapter only, from $tailscaleRange only."
