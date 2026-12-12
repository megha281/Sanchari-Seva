<#
 One-time setup for Windows: checks prerequisites, creates the Python virtual environment, installs dependencies,
 creates .env (never overwrites), initialises the database and loads the labelled DEMO dataset.
 Run from the project folder:   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Fail($m) { Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

Step "Checking required software"
$py = $null
foreach ($c in @(@("py", "-3"), @("python"), @("python3"))) {
  try {
    $exe = $c[0]; $args2 = @(); if ($c.Count -gt 1) { $args2 = $c[1..($c.Count - 1)] }
    $v = & $exe @args2 -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null
    if ($LASTEXITCODE -eq 0 -and $v) {
      $parts = $v.Split("."); if ([int]$parts[0] -eq 3 -and [int]$parts[1] -ge 10) { $py = $c; Write-Host "Python $v found"; break }
    }
  } catch { }
}
if (-not $py) { Fail "Python 3.10 or newer is required. Install it from https://www.python.org/downloads/ (tick 'Add python.exe to PATH'), then re-run." }
try { $nv = (node --version).TrimStart("v"); if ([int]$nv.Split(".")[0] -lt 18) { Fail "Node.js 18 or newer is required (found $nv). Install from https://nodejs.org/" }; Write-Host "Node.js $nv found" }
catch { Fail "Node.js 18 or newer is required. Install from https://nodejs.org/ then re-run." }
try { $null = npm --version } catch { Fail "npm was not found. Reinstall Node.js." }

Step "Creating Python virtual environment (backend\.venv)"
$venv = Join-Path $Root "backend\.venv"
$vpy = Join-Path $venv "Scripts\python.exe"
if (-not (Test-Path $vpy)) {
  $exe = $py[0]; $args2 = @(); if ($py.Count -gt 1) { $args2 = $py[1..($py.Count - 1)] }
  & $exe @args2 -m venv $venv
  if ($LASTEXITCODE -ne 0) { Fail "Could not create the virtual environment." }
} else { Write-Host "Virtual environment already exists; reusing it." }

Step "Installing backend dependencies"
& $vpy -m pip install --upgrade pip
& $vpy -m pip install -r (Join-Path $Root "backend\requirements.txt")
if ($LASTEXITCODE -ne 0) { Fail "Backend dependency installation failed. Check your internet connection and the messages above." }

Step "Installing frontend dependencies"
Push-Location (Join-Path $Root "frontend")
npm install
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "npm install failed. Check your internet connection and the messages above." }
Pop-Location

Step "Local configuration (.env)"
$envFile = Join-Path $Root ".env"
if (Test-Path $envFile) {
  Write-Host ".env already exists and was NOT changed." -ForegroundColor Yellow
} else {
  $bytes = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
  (Get-Content (Join-Path $Root ".env.example") -Raw).Replace("SECRET_KEY=change-me", "SECRET_KEY=$secret") | Set-Content -Path $envFile -Encoding UTF8
  Write-Host "Created .env with a freshly generated SECRET_KEY."
}

Step "Initialising the database"
Push-Location (Join-Path $Root "backend")
& $vpy scripts\init_db.py
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "Database initialisation failed." }

Step "Loading the DEMO dataset (illustrative data, not verified KSRTC information)"
& $vpy scripts\seed_demo.py
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "Loading demo data failed." }

Step "Administrator account"
Write-Host "There is no default administrator. You can create one now, or later with:"
Write-Host "  backend\.venv\Scripts\python.exe backend\scripts\create_admin.py --email you@example.com --name `"Your Name`""
$ans = Read-Host "Create the administrator now? (y/N)"
if ($ans -match "^[Yy]") {
  $email = Read-Host "Admin email"; $name = Read-Host "Admin name"
  & $vpy scripts\create_admin.py --email $email --name $name
}
Pop-Location

Write-Host "`nSetup complete." -ForegroundColor Green
Write-Host "Optional: add your Gemini key to .env (GEMINI_API_KEY=...) to enable AI wording."
Write-Host "Start the app with:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1"
