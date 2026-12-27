#!/bin/sh
# Run after build-mac.sh. All test files live in a separate simulator app/container.
set -eu
cd "$(dirname "$0")/.."
app=$(mktemp -d .build/smoke.XXXXXXXX)/Kadr.app
cp -R .build/Payload/Kadr.app "$app"
plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
plutil -remove UIRequiredDeviceCapabilities "$app/Info.plist"
xcrun --sdk iphonesimulator clang -arch "$(uname -m)" -mios-simulator-version-min=16.0 \
    -fobjc-arc -fblocks -framework Foundation -framework Network -framework UIKit \
    -framework WebKit -framework Security -framework AVFoundation -framework AVFAudio \
    -framework AVKit -framework CoreMedia tests/simulator.m -o "$app/Kadr"
xcrun swift tests/fixture.swift "$app/fixture.mp4"
codesign --force --sign - "$app"
runtime=$(xcrun simctl list runtimes -j | node -e '
const ios=JSON.parse(require("fs").readFileSync(0)).runtimes.filter(r=>r.isAvailable && r.identifier.includes(".iOS-"));
console.log(ios.sort((a,b)=>b.version.localeCompare(a.version,"en",{numeric:true}))[0].identifier)')
device=$(xcrun simctl create KadrSmoke com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
trap 'xcrun simctl delete "$device"' EXIT
xcrun simctl bootstatus "$device" -b
bundle=app.ladaniwa.kadr
xcrun simctl install "$device" "$app"
data="$(xcrun simctl get_app_container "$device" "$bundle" data)/Library/Application Support/KadrLocal"
mkdir -p "$data"
for scenario in invalid oversized; do
    if [ "$scenario" = invalid ]; then
        printf '\377\376\377' > "$app.bad"
    else
        node -e 'process.stdout.write("x".repeat(512001))' > "$app.bad"
    fi
    cp "$app.bad" "$data/traffic.json"
    if [ "$scenario" = oversized ]; then
        mv "$data/library.json" "$data/first-library.json"
        # Preserve first-run preferences to test that onboarding is not repeated.
        test -s "$data/settings.json"
    fi
    xcrun simctl launch "$device" "$bundle"
    for i in $(seq 1 150); do
        test -s "$data/smoke.txt" && break
        sleep 1
    done
    if ! test -s "$data/smoke.txt" || ! test -s "$data/library.json" || ! test -s "$data/settings.json"; then
        echo "Failed simulator scenario: $scenario"
        xcrun simctl spawn "$device" log show --last 2m --predicate 'process == "Kadr"' | tail -50
        exit 1
    fi
    cat "$data/smoke.txt"
    echo
    cmp "$app.bad" "$data/traffic.json"
    xcrun simctl terminate "$device" "$bundle"
    mv "$data/smoke.txt" "$data/$scenario.txt"
    echo "PASS $runtime: panel, playback, close and isolated writes ($scenario traffic)"
done
