$ErrorActionPreference = "Stop"

# ============================================================
# Linux Case-Sensitivity Checker
# Checks JavaScript import/require paths against Git-tracked
# files exactly as Linux will see them.
# ============================================================

$root = (Resolve-Path (git rev-parse --show-toplevel)).Path
Set-Location $root

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Linux Case-Sensitivity Checker" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Project root: $root"
Write-Host ""

# ------------------------------------------------------------
# 1. Get the files Git will actually ship
# ------------------------------------------------------------

$paths = @(
    git -c core.quotepath=false ls-files --cached --others --exclude-standard
) | Where-Object {
    $_ -and (Test-Path -LiteralPath $_)
}

if ($paths.Count -eq 0) {
    Write-Host "[X] No Git files found." -ForegroundColor Red
    exit 1
}

Write-Host "[INFO] Files checked: $($paths.Count)" -ForegroundColor Gray
Write-Host ""

# ------------------------------------------------------------
# 2. Build case-sensitive indexes
# ------------------------------------------------------------

$exact = [System.Collections.Generic.HashSet[string]]::new(
    [System.StringComparer]::Ordinal
)

$byLower = @{}

foreach ($p in $paths) {

    $normalized = ($p -replace '\\', '/').TrimStart('./')

    [void]$exact.Add($normalized)

    $key = $normalized.ToLowerInvariant()

    # Detect duplicate files that differ only by case.
    if ($byLower.ContainsKey($key) -and $byLower[$key] -ne $normalized) {

        Write-Host "[X] DUPLICATE CASE FILES" -ForegroundColor Red
        Write-Host "  $($byLower[$key])" -ForegroundColor Yellow
        Write-Host "  $normalized" -ForegroundColor Yellow
        Write-Host ""

    } else {
        $byLower[$key] = $normalized
    }
}

# ------------------------------------------------------------
# 3. Regex patterns
# ------------------------------------------------------------

$patterns = @(

    # CommonJS
    [regex]'require\s*\(\s*["'']([^"'']+)["'']\s*\)',

    # ES Module:
    # import x from './file'
    # import './file'
    [regex]'\bimport\s+(?:[\s\S]*?\s+from\s+)?["'']([^"'']+)["'']',

    # export x from './file'
    [regex]'\bexport\s+(?:[\s\S]*?\s+from\s+)["'']([^"'']+)["'']'
)

# ------------------------------------------------------------
# 4. JavaScript files
# ------------------------------------------------------------

$jsFiles = @(
    $paths | Where-Object {
        $_ -match '\.m?js$' -and
        $_ -notmatch '(^|[/\\])node_modules([/\\]|$)'
    }
)

Write-Host "[INFO] JavaScript files checked: $($jsFiles.Count)"
Write-Host ""

# ------------------------------------------------------------
# 5. Counters
# ------------------------------------------------------------

$caseErrors = 0
$missingErrors = 0
$duplicateErrors = 0
$checkedImports = 0

# ------------------------------------------------------------
# 6. Resolve import path
# ------------------------------------------------------------

function Test-ImportPath {

    param(
        [string]$SourceFile,
        [string]$Spec
    )

    if (-not $Spec.StartsWith(".")) {
        return
    }

    $script:checkedImports++

    $sourceNormalized = ($SourceFile -replace '\\', '/')

    $sourceDir = [System.IO.Path]::GetDirectoryName($sourceNormalized)

    if ([string]::IsNullOrEmpty($sourceDir)) {
        $sourceDir = "."
    }

    $combined = Join-Path $sourceDir $Spec

    try {
        $full = [System.IO.Path]::GetFullPath(
            (Join-Path $root $combined)
        )
    }
    catch {
        Write-Host "[X] INVALID PATH" -ForegroundColor Red
        Write-Host "File:   $SourceFile" -ForegroundColor Yellow
        Write-Host "Import: $Spec" -ForegroundColor Yellow
        Write-Host ""

        $script:missingErrors++
        return
    }

    # Convert absolute path back to project-relative path.
    if ($full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $target = $full.Substring($root.Length).TrimStart('\', '/')
    }
    else {
        Write-Host "[X] PATH OUTSIDE PROJECT" -ForegroundColor Red
        Write-Host "File:   $SourceFile" -ForegroundColor Yellow
        Write-Host "Import: $Spec" -ForegroundColor Yellow
        Write-Host ""

        $script:missingErrors++
        return
    }

    $target = ($target -replace '\\', '/').TrimStart('./')

    # --------------------------------------------------------
    # Candidate paths used by Node.js resolution.
    # --------------------------------------------------------

    $candidates = @(
        $target,
        "$target.js",
        "$target.mjs",
        "$target.cjs",
        "$target.json",
        "$target/index.js",
        "$target/index.mjs",
        "$target/index.cjs"
    )

    # --------------------------------------------------------
    # Exact match = Linux-safe.
    # --------------------------------------------------------

    $exactMatch = $null

    foreach ($candidate in $candidates) {

        $candidateNormalized = ($candidate -replace '\\', '/').TrimStart('./')

        if ($exact.Contains($candidateNormalized)) {
            $exactMatch = $candidateNormalized
            break
        }
    }

    if ($null -ne $exactMatch) {
        return
    }

    # --------------------------------------------------------
    # No exact match.
    #
    # Search case-insensitively to determine whether this is
    # actually a CASE MISMATCH.
    # --------------------------------------------------------

    $caseMatch = $null

    foreach ($candidate in $candidates) {

        $candidateNormalized = ($candidate -replace '\\', '/').TrimStart('./')

        $key = $candidateNormalized.ToLowerInvariant()

        if ($byLower.ContainsKey($key)) {
            $caseMatch = $byLower[$key]
            break
        }
    }

    if ($null -ne $caseMatch) {

        Write-Host "[X] CASE MISMATCH" -ForegroundColor Red
        Write-Host "File:    $SourceFile" -ForegroundColor Yellow
        Write-Host "Import:  $Spec" -ForegroundColor Yellow
        Write-Host "Resolved: $target" -ForegroundColor Red
        Write-Host "Git file:  $caseMatch" -ForegroundColor Green
        Write-Host ""

        $script:caseErrors++
        return
    }

    # --------------------------------------------------------
    # Nothing found even case-insensitively.
    # --------------------------------------------------------

    Write-Host "[!] MISSING / UNRESOLVED IMPORT" -ForegroundColor DarkYellow
    Write-Host "File:   $SourceFile" -ForegroundColor Yellow
    Write-Host "Import: $Spec" -ForegroundColor Yellow
    Write-Host "Path:   $target" -ForegroundColor DarkYellow
    Write-Host ""

    $script:missingErrors++
}

# ------------------------------------------------------------
# 7. Scan JavaScript files
# ------------------------------------------------------------

foreach ($rel in $jsFiles) {

    $content = Get-Content -LiteralPath $rel -Raw -ErrorAction SilentlyContinue

    if ([string]::IsNullOrWhiteSpace($content)) {
        continue
    }

    foreach ($pattern in $patterns) {

        foreach ($match in $pattern.Matches($content)) {

            $spec = $match.Groups[1].Value

            Test-ImportPath `
                -SourceFile $rel `
                -Spec $spec
        }
    }
}

# ------------------------------------------------------------
# 8. Summary
# ------------------------------------------------------------

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Scan Summary" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "Files checked:       $($paths.Count)"
Write-Host "JS files checked:    $($jsFiles.Count)"
Write-Host "Imports checked:     $checkedImports"
Write-Host "Case mismatches:     $caseErrors"
Write-Host "Missing/unresolved:  $missingErrors"
Write-Host ""

# ------------------------------------------------------------
# 9. Final result
# ------------------------------------------------------------

if ($caseErrors -eq 0 -and $missingErrors -eq 0) {

    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "[OK] Linux path check passed." -ForegroundColor Green
    Write-Host "[OK] No case-sensitivity or missing import problems found." -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Cyan

    exit 0
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "[X] Linux path check FAILED." -ForegroundColor Red
Write-Host "Fix the reported import/path problems before deploying to Linux." -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan

exit 1
