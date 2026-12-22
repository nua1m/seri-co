@echo off
setlocal
cd /d "%~dp0"
set PORT=4178
set NODE_ENV=production
set SERI_DEV=0
echo Seri and Co. - Checking for a connected OpenAI preview...
echo Keep this window open during the demo. Press Ctrl+C to stop.
node tools/launch.mjs
if errorlevel 1 pause
