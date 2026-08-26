param(
    [string]$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
)

$ErrorActionPreference = "Stop"

$required = @(
    "docs/MASTER_PROMPT_INTEGRATED.md",
    "docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx",
    "docs/evidence/integrated/GATE_00_BASELINE.md",
    "docs/evidence/integrated/GATE_01_DOCUMENTATION.md",
    "docs/continuum/00_INDEX.md",
    "docs/continuum/DOCUMENTATION_AUDIT.md",
    "docs/continuum/04_REQUIREMENTS.md",
    "docs/continuum/22_TEST_AND_EVALUATION_PLAN.md",
    "docs/continuum/24_IMPLEMENTATION_ROADMAP_GATE_17.md",
    "docs/continuum/26_TRACEABILITY_MATRIX.md",
    "docs/continuum/39_MOBILE_FIELD_TEST_PLAN.md",
    "docs/continuum/adr/0001-deterministic-before-ml.md",
    "docs/continuum/adr/0002-local-first-source-of-truth.md",
    "docs/continuum/adr/0003-observation-provenance-and-uncertainty.md"
)

$errors = [System.Collections.Generic.List[string]]::new()
foreach ($relativePath in $required) {
    $path = Join-Path $RepositoryRoot $relativePath
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        $errors.Add("missing: $relativePath")
        continue
    }
    if ((Get-Item -LiteralPath $path).Length -eq 0) {
        $errors.Add("empty: $relativePath")
    }
}

$source = Join-Path $RepositoryRoot "docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx"
$expectedHash = "65253f672c0f33cb86030d30b29c1fb3f610539bc612637d89d9361191ad1f4d"
if (Test-Path -LiteralPath $source -PathType Leaf) {
    $actualHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        $errors.Add("source hash mismatch: expected $expectedHash, got $actualHash")
    }
}

$requirements = Join-Path $RepositoryRoot "docs/continuum/04_REQUIREMENTS.md"
if (Test-Path -LiteralPath $requirements -PathType Leaf) {
    $ids = Select-String -LiteralPath $requirements -Pattern "\b(CON-[A-Z]+-[0-9]{3})\b" -AllMatches |
        ForEach-Object { $_.Matches.Value }
    $duplicates = $ids | Group-Object | Where-Object Count -gt 1
    foreach ($duplicate in $duplicates) {
        $errors.Add("duplicate requirement id: $($duplicate.Name)")
    }
}

$result = [ordered]@{
    status = if ($errors.Count -eq 0) { "passed" } else { "failed" }
    checkedAt = (Get-Date).ToString("o")
    repository = $RepositoryRoot
    requiredFiles = $required.Count
    sourceSha256 = if (Test-Path -LiteralPath $source) { $actualHash } else { $null }
    errors = @($errors)
}

$result | ConvertTo-Json -Depth 4
if ($errors.Count -gt 0) {
    exit 1
}
