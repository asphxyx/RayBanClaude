@echo off
rem Right-click -> Run as administrator. Adds the one narrow firewall rule (Tailscale only).
rem firewall.cmd remove   takes it out again.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall.ps1" %*
pause
