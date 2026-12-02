@echo off
setlocal
set "EDITOR=C:\Program Files\Unity\Hub\Editor\6000.3.23f1\Editor\Unity.exe"
if defined UNITY_EDITOR set "EDITOR=%UNITY_EDITOR%"
if not exist "%EDITOR%" (
  echo Unity 6000.3.23f1 was not found. Add this folder in Unity Hub, or set UNITY_EDITOR to Unity.exe.
  pause
  exit /b 1
)
start "" "%EDITOR%" -projectPath "%~dp0."
