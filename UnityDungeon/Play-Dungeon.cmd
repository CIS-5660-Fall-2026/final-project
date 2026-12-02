@echo off
setlocal
if not exist "%~dp0Builds\Windows\2D Dungeon Generator.exe" (
  echo Build the Windows demo from Unity: Dungeon ^> Build Windows demo.
  echo Or run Build-Windows.ps1 in this folder.
  pause
  exit /b 1
)
start "" /D "%~dp0Builds\Windows" "%~dp0Builds\Windows\2D Dungeon Generator.exe"
