@echo off
cd /d "%~dp0"
node server.mjs --desktop
if errorlevel 1 pause
