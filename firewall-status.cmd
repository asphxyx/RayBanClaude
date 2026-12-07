@echo off
rem Shows every inbound firewall rule touching bun.exe or port 18790. No administrator needed.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall.ps1" status
pause
