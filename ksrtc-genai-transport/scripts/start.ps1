<#
 Starts the backend (FastAPI, port 8000) and frontend (Vite, port 5173) in two windows.
   powershell -ExecutionPolicy Bypass -File scripts\start.ps1
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$vpy = Join-Path $Root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $vpy) -or -not (Test-Path (Join-Path $Root "frontend\node_modules"))) {
  Write-Host "Setup has not been run yet. Run scripts\setup.ps1 first." -ForegroundColor Red; exit 1
}
if (-not (Test-Path (Join-Path $Root ".env"))) { Write-Host "Note: .env not found; run scripts\setup.ps1 (a temporary secret key will be used)." -ForegroundColor Yellow }

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\backend'; & '$vpy' -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000" | Out-Null
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npm run dev -- --host 127.0.0.1" | Out-Null

Write-Host ""
Write-Host "Started two windows (close them to stop the app)." -ForegroundColor Green
Write-Host "  Website:      http://localhost:5173"
Write-Host "  API:          http://127.0.0.1:8000/api/health"
Write-Host "  API docs:     http://127.0.0.1:8000/api/docs"
Write-Host "Give the servers a few seconds to start, then open the website."
Start-Sleep -Seconds 4
Start-Process "http://localhost:5173"
