param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if ((Test-Path -LiteralPath '.build/Payload/Kadr.app/Kadr') -or (Get-ChildItem -File -Filter '*.ipa')) {
    throw 'Move existing IPA files and staged Kadr executable aside before running Windows diagnostics.'
}
New-Item .build -ItemType Directory -Force | Out-Null

function Assert-KadrExit {
    if ($LASTEXITCODE -ne 0) { throw "Command exited with code $LASTEXITCODE" }
}
function Get-KadrArchive([string]$url,[string]$hash,[string]$path) {
    if (-not (Test-Path -LiteralPath $path) -or (Get-FileHash -LiteralPath $path).Hash -ne $hash) {
        curl.exe -fsSL --max-time 600 --retry 2 $url -o $path
        Assert-KadrExit
    }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $hash) { throw "Incorrect SHA256 for $path" }
}
Get-ChildItem -Path App -Filter '*.js' -File | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Invalid JavaScript in $($_.Name)" }
}
Write-Output 'Windows resource and test diagnostics only. No installable IPA.'
node tools/resources.js
Assert-KadrExit
if ($Test) {
    $zig = '.\.build\zig-windows-x86_64-0.13.0\zig.exe'
    if (-not (Test-Path $zig)) {
        Get-KadrArchive 'https://ziglang.org/download/0.13.0/zig-windows-x86_64-0.13.0.zip' 'd859994725ef9402381e557c60bb57497215682e355204d754ee3df75ee3c158' '.build\zig.zip'
        tar.exe -xf .build\zig.zip -C .build
        Assert-KadrExit
    }
    if ((Get-FileHash -LiteralPath $zig).Hash -ne '2E44AF5BBF7A72EF8CBDAE370284687C95D65A19AFFA469D2AD0364D905B8E84') { throw 'Unexpected Zig binary' }
    # Use the same installed browser for all Edge tests, including on clean runners.
    if (-not $env:EDGE) {
        foreach ($root in ${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) {
            if (-not $root) { continue }
            $candidate = Join-Path $root 'Microsoft\Edge\Application\msedge.exe'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                $env:EDGE = $candidate
                break
            }
        }
    }
    if (-not $env:EDGE -or -not (Test-Path -LiteralPath $env:EDGE -PathType Leaf)) {
        throw 'Microsoft Edge is required for -Test. Set EDGE to the installed executable.'
    }
    if (-not (Test-Path '.build/node_modules/playwright-core')) {
        npm.cmd install --prefix .build --no-audit --no-fund --ignore-scripts --save-exact playwright-core@1.56.1
        Assert-KadrExit
    }
    & $zig cc -target x86_64-windows-gnu -Oz -g0 tests/gestures.c -o .build/gestures.exe
    Assert-KadrExit
    & .\.build\gestures.exe
    Assert-KadrExit
    Write-Output 'PASS gesture direction, brightness and volume limits, seekable ranges'
    & $zig cc -target x86_64-windows-gnu -Oz -g0 tests/session.c -o .build/session.exe
    Assert-KadrExit
    & .\.build\session.exe
    Assert-KadrExit
    Write-Output 'PASS session phases, command permissions and pending write transitions'
    & $zig cc -target x86_64-windows-gnu -Oz -g0 tests/metered-policy.c -o .build/metered-policy.exe
    Assert-KadrExit
    & .\.build\metered-policy.exe
    Assert-KadrExit
    node tests/preferences-file.js
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    node tests/preferences-file-panel.js
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    node tests/diagnostic-export.js
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    node tests/panel-polling.js
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    node tests/diagnostic-export-panel.js
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    node tests/bridge-panel.js
    Assert-KadrExit
    node tests/reliability.js
    Assert-KadrExit
    node tests/player.js
    Assert-KadrExit
    & $zig cc -target x86_64-windows-gnu -Oz -g0 tests/archive.c -o .build/archive.exe
    Assert-KadrExit
    & .\.build\archive.exe
    Assert-KadrExit
    node tests/network-boundary.js
    Assert-KadrExit
    node tests/usage.js
    Assert-KadrExit
    node tests/updates.js
    Assert-KadrExit
    node tests/validation.js
    Assert-KadrExit
    node tests/intro.js
    Assert-KadrExit
    node tests/inputs.js
    Assert-KadrExit
    node tests/core.js
    Assert-KadrExit
    node tests/shared.js
    Assert-KadrExit
    node tests/library.js
    Assert-KadrExit
    node tests/collections.js
    Assert-KadrExit
    node tests/sources.js
    Assert-KadrExit
    node tests/posters.js
    Assert-KadrExit
    node tests/traffic.js
    Assert-KadrExit
    node tests/playback.js
    Assert-KadrExit
    node tests/playback-traces.js > .build/playback-traces.json
    Assert-KadrExit
    Write-Output 'PASS segmented playback scenarios and network transitions'
    node tests/sensor.js
    Assert-KadrExit
    node tests/ads.js
    Assert-KadrExit
    foreach ($suite in 'appearance', 'compact', 'headings', 'shelf', 'source-launch', 'watch', 'lens', 'lens-appearance', 'tracks', 'compatibility', 'query-identity', 'archive', 'credits', 'continuity', 'metered-policy', 'insights', 'cinema', 'traffic-dates') {
        node "tests/$suite.js"
        Assert-KadrExit
    }
    node tests/ui.js
    Assert-KadrExit
    node tests/ui.js --en
    Assert-KadrExit
}
