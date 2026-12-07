@echo off
rem never-sleep.cmd on      PC never sleeps or hibernates while plugged in (previous values are remembered)
rem never-sleep.cmd off     puts the previous values back
rem never-sleep.cmd         shows the current values
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\never-sleep.ps1" %*
