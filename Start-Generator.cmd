@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-generator.ps1"
if errorlevel 1 pause
