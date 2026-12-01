param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$nodePath = (Get-Command node -ErrorAction Stop).Source
Push-Location -LiteralPath $projectRoot
try {
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules'))) {
        throw 'Run npm ci in the project folder once before starting the generator.'
    }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'The generator build failed.' }
    $health = $null
    try { $health = Invoke-RestMethod -Uri 'http://127.0.0.1:4173/healthz' -TimeoutSec 2 } catch {}
    if ($health -and $health.app -ne '2d-dungeon-generator') {
        throw 'Port 4173 belongs to another application.'
    }
    if (-not $health) {
        $serverPath = Join-Path $PSScriptRoot 'serve-preview.mjs'
        Start-Process -FilePath $nodePath -ArgumentList @(('"' + $serverPath + '"')) -WorkingDirectory $projectRoot -WindowStyle Hidden
        for ($attempt = 0; $attempt -lt 15; $attempt++) {
            Start-Sleep -Milliseconds 200
            try { $health = Invoke-RestMethod -Uri 'http://127.0.0.1:4173/healthz' -TimeoutSec 1 } catch {}
            if ($health.app -eq '2d-dungeon-generator') { break }
        }
    }
    if ($health.app -ne '2d-dungeon-generator') { throw 'The local generator server did not start.' }
    Write-Host 'Ready: http://127.0.0.1:4173/'
    if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:4173/' }
} finally { Pop-Location }
