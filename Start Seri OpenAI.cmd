@echo off
setlocal
cd /d "%~dp0"
title Seri and Co. - OpenAI connection
echo Seri verifies the model with a small API request at startup.
echo Keep this window open. Server changes reload automatically. Press Ctrl+C to stop.
powershell.exe -NoProfile -STA -File "%~dp0tools\seri-key.ps1"
if errorlevel 1 pause
