#!/bin/sh
# Run after build-mac.sh. All test files live in a separate simulator app/container.
set -eu
cd "$(dirname "$0")/.."
mode=${1:-standard}
case "$mode" in
    all|standard|archive|lens|media) ;;
    *) echo "Unknown scenario: $mode" >&2; exit 2 ;;
esac
runtime=$(xcrun simctl list runtimes -j | node -e '
const ios=JSON.parse(require("fs").readFileSync(0)).runtimes.filter(r=>r.isAvailable && r.identifier.includes(".iOS-"));
console.log(ios.sort((a,b)=>b.version.localeCompare(a.version,"en",{numeric:true}))[0].identifier)')
device=$(xcrun simctl create KadrSmoke com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
trap 'xcrun simctl delete "$device"' EXIT
# Preserve simctl progress (including Data Migration) in the job log.
# Cold iOS migration can exceed four minutes on hosted Intel runners.
# Allow ten minutes for boot only; fixture deadlines and exit checks are unchanged.
# A stalled OS boot must fail before any fixture can report success.
node - "$device" <<'JS'
const {spawnSync}=require('node:child_process');
const device=process.argv[2];
const boot=spawnSync('xcrun',['simctl','bootstatus',device,'-b'],
  {stdio:'inherit',timeout:600000,killSignal:'SIGKILL'});
if(boot.status!==0){
  console.error('Simulator boot failed',device,boot.error?.code||boot.signal||boot.status);
  spawnSync('xcrun',['simctl','list','devices','booted'],{stdio:'inherit',timeout:10000,killSignal:'SIGKILL'});
  process.exit(1);
}
JS

# Each invocation gets its own process, port, build directory and app sandbox.
run_fixture() (
bundle=$2
app=$(mktemp -d .build/smoke.XXXXXXXX)/Kadr.app
cp -R .build/Payload/Kadr.app "$app"
plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
plutil -remove UIRequiredDeviceCapabilities "$app/Info.plist"
source_file=tests/simulator.m
if [ "${1:-standard}" = standard ]; then
  node tests/contract.js "$app/bridge-vectors.json"
  cp tests/lifecycle.json "$app/bridge-lifecycle.json"
fi
if [ "${1:-}" = media ]; then source_file=tests/simulator-media.m; fi
if [ "${1:-}" = archive ]; then source_file=tests/simulator-archive.m; fi
if [ "${1:-}" = lens ]; then source_file=tests/simulator-lens.m; fi
# Simulator sandbox identity lives in the Mach-O, not in the host signature.
# Give each disposable fixture its own application identifier and Keychain group.
ent="${app%/*}/simulated-entitlements.plist"
group="KADRTEST00.$bundle"
plutil -create xml1 "$ent"
plutil -insert application-identifier -string "$group" "$ent"
plutil -insert keychain-access-groups -json '[]' "$ent"
plutil -insert keychain-access-groups.0 -string "$group" "$ent"
/usr/bin/derq query -f xml -i "$ent" -o "$ent.der" --raw
xcrun --sdk iphonesimulator clang -arch "$(uname -m)" -mios-simulator-version-min=16.0 \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$ent" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __ents_der -Xlinker "$ent.der" \
    -fobjc-arc -fblocks -Wall -Werror=implicit-function-declaration -Werror=incompatible-pointer-types -framework Foundation -framework Network -framework UIKit \
    -framework WebKit -framework Security -framework UniformTypeIdentifiers -framework AVFoundation -framework AVFAudio \
    -framework AVKit -framework CoreGraphics -framework CoreMedia -DKADR_STORE_TEST "$source_file" App/KadrStore.m App/KadrNetworkGuard.m App/KadrPathMonitor.m App/KadrRequestClient.m App/KadrSiteSession.m App/KadrArchiveStore.m App/KadrPlayerSurface.m App/KadrPlaybackSession.m -o "$app/Kadr"
node tests/fixture-generate.js "$app/fixture.mp4" "${1:-standard}"
if [ "${1:-}" = media ]; then cp tests/udta-titled-tracks.mp4 "$app/titled-tracks.mp4"; fi
# Test container only. No ATS changes to the shipping application.
plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$app/Info.plist"
plutil -replace CFBundleIdentifier -string "$bundle" "$app/Info.plist"
codesign --force --sign - "$app"
xcrun simctl install "$device" "$app"
data="$(xcrun simctl get_app_container "$device" "$bundle" data)/Library/Application Support/KadrLocal"
mkdir -p "$data"
if [ "${1:-}" = media ]; then
    node tests/media-server.js "$data/media-port.txt" &
    fixture=$!
    trap 'kill "$fixture" 2>/dev/null || true' EXIT
    for i in $(seq 1 15); do test -s "$data/media-port.txt" && break; sleep 1; done
    test -s "$data/media-port.txt"
fi
if [ "${1:-}" = lens ] || [ "${1:-}" = media ] || [ "${1:-}" = archive ]; then
    xcrun simctl launch "$device" "$bundle"
    limit=90
    if [ "$1" = lens ]; then limit=150; fi
    for i in $(seq 1 "$limit"); do
        if test -s "$data/$1.txt"; then
            cat "$data/$1.txt"
            grep -qi "^PASS $1 " "$data/$1.txt"
            exit
        fi
        sleep 1
    done
    if [ "$1" = lens ] && test -s "$data/lens-step.txt"; then cat "$data/lens-step.txt"; fi
    echo "$1 smoke timed out"
    exit 1
fi
node tests/session-fixture.js "$data/port.txt" &
fixture=$!
trap 'kill "$fixture" 2>/dev/null || true' EXIT
for i in $(seq 1 15); do test -s "$data/port.txt" && break; sleep 1; done
test -s "$data/port.txt"
# Only dump known test markers, never the underlying library, settings or cookies.
diagnose() {
    echo "Failed simulator scenario: $scenario ($1)"
    for name in smoke.txt library.json settings.json session.txt; do
        if test -s "$data/$name"; then echo "present: $name"; else echo "MISSING: $name"; fi
    done
    for name in player-stage.json surface.json fixture-stage.json keychain-probe.json bridge-probe.json smoke-failure.json fixture-failure.json session.txt smoke.txt; do
        if test -s "$data/$name"; then printf '%s: ' "$name"; cat "$data/$name"; echo; fi
    done
    if kill -0 "$fixture" 2>/dev/null; then echo "loopback server: running"; else echo "loopback server: stopped"; fi
    xcrun simctl spawn "$device" log show --last 2m --predicate 'process == "Kadr"' | tail -50 || true
    exit 1
}
for scenario in invalid oversized; do
    if [ "$scenario" = invalid ]; then
        printf '\377\376\377' > "$app.bad"
    else
        node -e 'process.stdout.write("x".repeat(512001))' > "$app.bad"
    fi
    cp "$app.bad" "$data/traffic.json"
    if [ "$scenario" = oversized ]; then
        mv "$data/library.json" "$data/first-library.json"
        # Prove the second launch really starts with only the valid mirror.
        test ! -e "$data/library.json"
        cmp "$data/first-library.json" "$data/library-copy.json"
        # Preserve first-run preferences to test that onboarding is not repeated.
        test -s "$data/settings.json"
    fi
    xcrun simctl launch "$device" "$bundle"
    for i in $(seq 1 150); do
        if test -s "$data/smoke-failure.json" || test -s "$data/fixture-failure.json"; then diagnose "explicit failure"; fi
        test -s "$data/smoke.txt" && test -s "$data/session.txt" && break
        sleep 1
    done
    for name in smoke.txt library.json settings.json session.txt; do
        test -s "$data/$name" || diagnose "missing $name"
    done
    expected=seeded
    if [ "$scenario" = oversized ]; then expected=cleared; fi
    test "$(cat "$data/session.txt")" = "$expected" || diagnose "wrong session result"
    mv "$data/session.txt" "$data/session-$scenario.txt"
    echo "PASS local website data $expected"
    grep -q '^PASS local AVPlayer readyForDisplay observed after ' "$data/smoke.txt" || diagnose "invalid playback result"
    cat "$data/smoke.txt"
    echo
    cmp "$app.bad" "$data/traffic.json" || diagnose "traffic evidence changed"
    cmp "$data/library.json" "$data/library-copy.json" || diagnose "library mirror diverged"
    xcrun simctl terminate "$device" "$bundle"
    mv "$data/smoke.txt" "$data/$scenario.txt"
    for name in player-stage.json surface.json fixture-stage.json keychain-probe.json; do
        if test -s "$data/$name"; then
            printf '%s %s: ' "$scenario" "$name"; cat "$data/$name"; echo
            mv "$data/$name" "$data/$scenario-$name"
        fi
    done
    echo "PASS $runtime: panel, playback, close and isolated writes ($scenario traffic)"
done
)

base=app.ladaniwa.kadr
if [ "$mode" = all ]; then
    failed=0
    bad=''
    for suite in standard archive lens media; do
        bundle="$base.$suite"
        echo "Running $suite on $device"
        # Run each fixture with strict errexit, but collect independent results.
        # A shell conditional around the function would suppress errexit inside it.
        set +e
        (set -e; run_fixture "$suite" "$bundle")
        rc=$?
        set -e
        clean=0
        xcrun simctl uninstall "$device" "$bundle" || clean=$?
        if [ "$rc" -eq 0 ] && [ "$clean" -eq 0 ]; then
            result=PASS
        else
            result=FAIL
            failed=1
            bad="$bad $suite"
        fi
        printf '%s suite=%s fixture_rc=%s uninstall_rc=%s\n' "$result" "$suite" "$rc" "$clean"
    done
    if [ "$failed" -ne 0 ]; then
        printf 'Failed suites:%s\n' "$bad" >&2
        exit 1
    fi
else
    run_fixture "$mode" "$base"
fi
