@echo off
rem Starts Claude Code with the glasses channel attached (the channel server starts with it).
rem Keep this window open while you use the glasses. Close it to switch everything off.
setlocal
cd /d "%~dp0"

rem Bun installed with winget is not always on PATH yet
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Oven-sh.Bun_*") do set "PATH=%%D\bun-windows-x64;%PATH%"
set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.bun\bin;%PATH%"

where bun >nul 2>nul
if errorlevel 1 (
  echo Bun was not found. Install it once with:  winget install Oven-sh.Bun
  pause
  exit /b 1
)
where claude >nul 2>nul
if errorlevel 1 (
  echo Claude Code was not found. Install it once with:  npm install -g @anthropic-ai/claude-code
  pause
  exit /b 1
)

rem Claude must run on the Claude subscription login, never on a paid API key. These only
rem affect this window; your saved environment variables are left alone.
set "ANTHROPIC_API_KEY="
set "ANTHROPIC_AUTH_TOKEN="

rem Switches the voice safety gate on (channel\guard.ts, wired up in .claude\settings.json)
set "RAYBANCLAUDE_VOICE=1"
if not defined RAYBANCLAUDE_NO_BROWSER set "RAYBANCLAUDE_OPEN_DASHBOARD=1"

rem Project folders voice work may touch (glasses.config.json). Until you list some: only this repo.
set "ADD_DIRS="
for /f "usebackq delims=" %%A in (`bun channel\launch-args.ts`) do set "ADD_DIRS=%%A"

echo.
echo   RayBan Claude - dashboard and pairing QR code: http://localhost:18790
echo   Claude Code asks once whether to load the development channel: choose yes.
echo.

rem Loud warning if Tailscale is not up yet. The server keeps checking every few seconds and
rem starts listening on the Tailscale address as soon as it appears - no restart needed.
rem With Tailscale up it then makes a real connection to this PC's own Tailscale address and
rem prints SELF-CHECK PASS or SELF-CHECK FAIL (a listening socket is not proof). The server
rem repeats that check while it runs and shows the result on the dashboard.
bun channel\preflight.ts

rem Never --dangerously-skip-permissions: anything not listed here is read back on the glasses
rem and needs your spoken "confirm".
claude --dangerously-load-development-channels server:raybanclaude ^
  --permission-mode acceptEdits ^
  --allowedTools "mcp__raybanclaude__reply" "mcp__raybanclaude__edit_message" "mcp__raybanclaude__request_photo" ^
    "mcp__raybanclaude__confirm_action" "mcp__raybanclaude__save_that" "mcp__raybanclaude__set_watching" ^
    "mcp__raybanclaude__watch_pass" "mcp__raybanclaude__phone_action" "mcp__raybanclaude__remember" ^
    "mcp__raybanclaude__forget" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" "Bash(git add:*)" ^
    "Bash(git commit:*)" "Bash(ls:*)" "Bash(bun test:*)" "Bash(npm test:*)" "Bash(pytest:*)" ^
  %ADD_DIRS% %*
endlocal
