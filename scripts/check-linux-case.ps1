$root = (Get-Location).Path

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Linux Case-Sensitivity Checker" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$files = Get-ChildItem -Path $root -Recurse -File -Filter *.js

$errors = 0

foreach ($file in $files) {

    $content = Get-Content $file.FullName -Raw

    $matches = [regex]::Matches(
        $content,
        "require\s*\(\s*['""]([^'""]+)['""]\s*\)"
    )

    foreach ($match in $matches) {

        $importPath = $match.Groups[1].Value

        if (-not $importPath.StartsWith(".")) {
            continue
        }

        $fileDirectory = Split-Path $file.FullName
        $parts = ($importPath -split "[/\\]")

        $currentPath = $fileDirectory
        $valid = $true
        $actualPath = ""

        foreach ($part in $parts) {

            if ($part -eq "." -or $part -eq "") {
                continue
            }

            if ($part -eq "..") {
                $currentPath = Split-Path $currentPath
                continue
            }

            $items = Get-ChildItem -Path $currentPath -Force -ErrorAction SilentlyContinue

            $exact = $items | Where-Object {
                $_.Name -ceq $part
            }

            $caseInsensitive = $items | Where-Object {
                $_.Name -ieq $part
            }

            if ($exact) {

                $currentPath = Join-Path $currentPath $exact.Name

            }
            elseif ($caseInsensitive) {

                Write-Host "❌ CASE MISMATCH" -ForegroundColor Red
                Write-Host "File: $($file.FullName)" -ForegroundColor Yellow
                Write-Host "Require: $importPath" -ForegroundColor Yellow
                Write-Host "Wrong:   $part" -ForegroundColor Red
                Write-Host "Actual:  $($caseInsensitive.Name)" -ForegroundColor Green
                Write-Host ""

                $errors++
                $valid = $false
                break
            }
            else {

                # Try .js
                $jsFile = $items | Where-Object {
                    $_.Name -ieq "$part.js"
                }

                if ($jsFile) {

                    if ($jsFile.Name -cne "$part.js") {

                        Write-Host "❌ CASE MISMATCH" -ForegroundColor Red
                        Write-Host "File: $($file.FullName)" -ForegroundColor Yellow
                        Write-Host "Require: $importPath" -ForegroundColor Yellow
                        Write-Host "Wrong:   $part.js" -ForegroundColor Red
                        Write-Host "Actual:  $($jsFile.Name)" -ForegroundColor Green
                        Write-Host ""

                        $errors++
                        $valid = $false
                    }

                    $currentPath = Join-Path $currentPath $jsFile.Name
                }
                else {
                    $valid = $false
                    break
                }
            }
        }
    }
}

Write-Host "========================================" -ForegroundColor Cyan

if ($errors -eq 0) {
    Write-Host "✅ No case-sensitivity problems found!" -ForegroundColor Green
}
else {
    Write-Host "❌ Found $errors case-sensitivity problems." -ForegroundColor Red
    Write-Host "Fix them before pushing to Linux." -ForegroundColor Yellow
}

Write-Host "========================================" -ForegroundColor Cyan