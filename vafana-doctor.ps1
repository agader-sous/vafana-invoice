$ErrorActionPreference = "Continue"
$Project = $PSScriptRoot
Set-Location $Project
$Log = Join-Path $Project "vafana-doctor-report.txt"
$Results = @()

"VAFANA DOCTOR REPORT - $(Get-Date)" | Set-Content $Log

function Run-Check {
    param([string]$Name, [string]$Command, [string[]]$Arguments)

    Write-Host "`n=== $Name ===" -ForegroundColor Cyan
    "=== $Name ===" | Add-Content $Log

    & $Command @Arguments 2>&1 | Tee-Object -FilePath $Log -Append
    $code = $LASTEXITCODE

    if ($code -eq 0) {
        Write-Host "$Name : PASSED" -ForegroundColor Green
        $script:Results += "$Name : PASSED"
    } else {
        Write-Host "$Name : FAILED (Exit $code)" -ForegroundColor Red
        $script:Results += "$Name : FAILED (Exit $code)"
    }
}

Write-Host "`nVAFANA AUTO DOCTOR" -ForegroundColor Cyan
Write-Host "Project: $Project"

if (!(Test-Path (Join-Path $Project "package.json")) -or !(Test-Path (Join-Path $Project "src\app\dashboard\page.tsx"))) {
    Write-Host "ERROR: Project files missing." -ForegroundColor Red
    exit 1
}

if (!(Test-Path (Join-Path $Project "node_modules"))) {
    Write-Host "ERROR: node_modules missing. Run npm.cmd install first." -ForegroundColor Red
    exit 1
}

Run-Check "ESLINT" "npm.cmd" @("run", "lint")
Run-Check "TYPESCRIPT" "npx.cmd" @("tsc", "--noEmit")
Run-Check "PRODUCTION BUILD" "npm.cmd" @("run", "build")

"`n=== SUMMARY ===" | Add-Content $Log
$Results | ForEach-Object { $_ | Tee-Object -FilePath $Log -Append }

Write-Host "`nReport saved: $Log" -ForegroundColor Cyan
$failedChecks = @($Results | Where-Object { $_ -match " : FAILED " })

if ($failedChecks.Count -gt 0) {
    Write-Host "Some checks failed. Review the report." -ForegroundColor Yellow
    exit 1
} else {
    Write-Host "All Doctor checks passed." -ForegroundColor Green
    exit 0
}



