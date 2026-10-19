$ErrorActionPreference = "Stop"
$root = (Resolve-Path (git rev-parse --show-toplevel)).Path
Set-Location $root

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Linux Case-Sensitivity Checker (git-based)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Source of truth = what git will ship (tracked + new untracked, minus ignored/deleted)
$paths = git -c core.quotepath=false ls-files --cached --others --exclude-standard |
    Where-Object { Test-Path -LiteralPath $_ }

# Ordinal set = case-SENSITIVE (a plain @{} hashtable is case-insensitive in PowerShell)
$exact = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
$byLower = @{}
foreach ($p in $paths) {
    [void]$exact.Add($p)
    $byLower[$p.ToLowerInvariant()] = $p
}

$requireRx = [regex]"require\s*\(\s*['""]([^'""]+)['""]\s*\)"
$errors = 0
$unresolved = @()

$jsFiles = $paths | Where-Object { $_ -like "*.js" -and $_ -notlike "node_modules/*" }

foreach ($rel in $jsFiles) {
    $content = Get-Content -LiteralPath $rel -Raw -ErrorAction SilentlyContinue
    if ([string]::IsNullOrEmpty($content)) { continue }

    $dir = Join-Path $root ([System.IO.Path]::GetDirectoryName($rel))

    foreach ($m in $requireRx.Matches($content)) {
        $spec = $m.Groups[1].Value
        if (-not $spec.StartsWith(".")) { continue }

        $full = [System.IO.Path]::GetFullPath((Join-Path $dir $spec))
        $target = $full.Substring($root.Length).TrimStart('\', '/') -replace '\\', '/'
        $candidates = @($target, "$target.js", "$target.json", "$target/index.js")

        if ($candidates | Where-Object { $exact.Contains($_) }) { continue }

        $found = $false
        foreach ($c in $candidates) {
            $key = $c.ToLowerInvariant()
            if ($byLower.ContainsKey($key)) {
                Write-Host "[X] CASE MISMATCH" -ForegroundColor Red
                Write-Host "File:    $rel" -ForegroundColor Yellow
                Write-Host "Require: $spec" -ForegroundColor Yellow
                Write-Host "Wrong:   $c" -ForegroundColor Red
                Write-Host "In git:  $($byLower[$key])" -ForegroundColor Green
                Write-Host ""
                $errors++
                $found = $true
                break
            }
        }
        if (-not $found) { $unresolved += "$rel -> $spec" }
    }
}

if ($unresolved.Count -gt 0) {
    Write-Host "Unresolved (not a case issue; missing file or dynamic path):" -ForegroundColor DarkYellow
    $unresolved | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkYellow }
    Write-Host ""
}

Write-Host "========================================" -ForegroundColor Cyan
if ($errors -eq 0) {
    Write-Host "[OK] No case-sensitivity problems found." -ForegroundColor Green
} else {
    Write-Host "[X] Found $errors case-sensitivity problems." -ForegroundColor Red
    Write-Host "Fix the require (not the file name) before pushing to Linux." -ForegroundColor Yellow
}
Write-Host "========================================" -ForegroundColor Cyan

if ($errors -gt 0) { exit 1 }