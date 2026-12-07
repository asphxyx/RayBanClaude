@echo off
rem Right-click -> Run as administrator. Removes the rules Windows created for bun.exe from its
rem "Windows Security" popup, then adds the narrow firewall rules (Tailscale only): one for the
rem port and one for bun.exe itself, so that popup does not come back.
rem firewall.cmd remove   takes our rules out again (nothing else).
rem firewall.cmd status   lists every inbound rule touching bun.exe or the port (no admin needed).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall.ps1" %*
pause
