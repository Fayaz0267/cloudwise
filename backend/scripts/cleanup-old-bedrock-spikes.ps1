param(
    [switch]$Preview
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

# Exact allow-list: only obsolete experimental Bedrock spike runners/tests/configs.
# Production backend tests, direct bedrock-test.json, user bedrock-tool-test.json,
# and historical *-results.json reports are intentionally preserved.
$obsoleteRelativePaths = @(
    'backend\scripts\bedrock-tool-spike.mjs',
    'backend\scripts\bedrock-tool-spike-v2.mjs',
    'backend\scripts\bedrock-tool-spike-v2-core.mjs',
    'backend\scripts\bedrock-tool-spike-v2-1.mjs',
    'backend\scripts\bedrock-tool-spike-v2-1-core.mjs',
    'backend\scripts\bedrock-tool-spike-v2-2.mjs',
    'backend\scripts\bedrock-tool-spike-v2-2-core.mjs',
    'backend\scripts\bedrock-tool-spike-v2-3.mjs',
    'backend\scripts\bedrock-tool-spike-v2-3-core.mjs',
    'backend\scripts\bedrock-invoice-regression.mjs',
    'backend\scripts\bedrock-invoice-regression-core.mjs',
    'backend\test\bedrock-tool-spike-v2.test.mjs',
    'backend\test\bedrock-tool-spike-v2-1.test.mjs',
    'backend\test\bedrock-tool-spike-v2-2.test.mjs',
    'backend\test\bedrock-tool-spike-v2-3.test.mjs',
    'backend\test\bedrock-invoice-regression.test.mjs',
    'bedrock-tool-test-v2.json',
    'bedrock-tool-test-v2-1.json',
    'bedrock-tool-test-v2-2.json',
    'bedrock-tool-test-v2-3.json',
    'bedrock-invoice-regression-config.json'
)

$removed = 0
$missing = 0
foreach ($relativePath in $obsoleteRelativePaths) {
    $fullPath = Join-Path $projectRoot $relativePath
    if (Test-Path -LiteralPath $fullPath -PathType Leaf) {
        if ($Preview) {
            Write-Host "[PREVIEW] Would remove $relativePath"
        } else {
            Remove-Item -LiteralPath $fullPath -Force
            Write-Host "Removed $relativePath"
        }
        $removed++
    } else {
        $missing++
    }
}

if ($Preview) {
    Write-Host "`nPreview complete: $removed obsolete files would be removed; $missing were already absent."
} else {
    Write-Host "`nCleanup complete: $removed obsolete files removed; $missing were already absent."
    Write-Host 'Preserved: production backend tests, bedrock-test.json, bedrock-tool-test.json, and historical *-results.json reports.'
}
