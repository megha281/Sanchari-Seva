# Runs backend tests (pytest), frontend tests (vitest) and the frontend production build.
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
$vpy = Join-Path $Root "backend\.venv\Scripts\python.exe"
Push-Location (Join-Path $Root "backend"); & $vpy -m pytest -q; $a = $LASTEXITCODE; Pop-Location
Push-Location (Join-Path $Root "frontend"); npm test; $b = $LASTEXITCODE; npm run build; $c = $LASTEXITCODE; Pop-Location
Write-Host "pytest exit=$a  vitest exit=$b  build exit=$c"
if ($a + $b + $c -ne 0) { exit 1 }
