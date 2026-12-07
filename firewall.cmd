@echo off
rem Right-click -> Run as administrator. Removes the rules Windows created for bun.exe from its
rem "Windows Security" popup, then adds the one narrow firewall rule (Tailscale only).
rem firewall.cmd remove   takes our rule out again (nothing else).
rem firewall.cmd status   lists every inbound rule touching bun.exe or the port (no admin needed).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall.ps1" %*
pause
