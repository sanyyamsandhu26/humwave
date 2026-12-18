@echo off
rem Double-click to start Humwave and open it in your browser.
cd /d "%~dp0"
start "" "http://localhost:5173/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
