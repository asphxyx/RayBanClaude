@echo off
rem Replaces the connection token. Every paired phone is disconnected; scan the QR code again afterwards.
setlocal
cd /d "%~dp0"
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Oven-sh.Bun_*") do set "PATH=%%D\bun-windows-x64;%PATH%"
set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.bun\bin;%PATH%"
bun channel\rotate-token.ts
endlocal
pause
