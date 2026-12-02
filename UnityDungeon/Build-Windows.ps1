param([string]$UnityEditor = 'C:\Program Files\Unity\Hub\Editor\6000.3.23f1\Editor\Unity.exe')
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $UnityEditor)) { throw 'Unity Editor not found. Supply -UnityEditor with the full path to Unity.exe.' }
$projectPath = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$logDirectory = Join-Path $projectPath 'Logs'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$logPath = Join-Path $logDirectory 'windows-build.log'
$unityArguments = @('-batchmode', '-quit', '-projectPath', ('"' + $projectPath + '"'), '-executeMethod', 'DungeonGen.Editor.ProjectSetup.BuildWindows', '-logFile', ('"' + $logPath + '"'))
$buildProcess = Start-Process -FilePath $UnityEditor -ArgumentList $unityArguments -WindowStyle Hidden -PassThru -Wait
if ($buildProcess.ExitCode -ne 0) { throw "Unity build failed. See $logPath" }
Write-Output (Join-Path $projectPath 'Builds\Windows\2D Dungeon Generator.exe')
