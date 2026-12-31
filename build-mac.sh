#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ "$(uname -s)" = Darwin ] || { echo 'Xcode and the iPhoneOS SDK on macOS are required' >&2; exit 1; }
mkdir -p .build
device=$(mktemp -d .build/iphoneos.XXXXXXXX)
sdk=$(xcrun --sdk iphoneos --show-sdk-path)
version=$(xcrun --sdk iphoneos --show-sdk-version)
plutil -lint App/Info.plist App/PrivacyInfo.xcprivacy
for script in App/*.js; do node --check "$script"; done
xcrun --sdk iphoneos clang -isysroot "$sdk" -arch arm64 -include tools/device-build.h -miphoneos-version-min=16.0 -fobjc-arc -fblocks -Wall -Werror=implicit-function-declaration -Werror=incompatible-pointer-types -Oz \
  -framework Foundation -framework Network -framework UIKit -framework WebKit -framework Security -framework UniformTypeIdentifiers \
  -framework AVFoundation -framework AVFAudio -framework AVKit -framework CoreGraphics -framework CoreMedia \
  -Wl,-no_adhoc_codesign -Wl,-headerpad,0x1000 App/main.m App/KadrStore.m App/KadrNetworkGuard.m App/KadrPathMonitor.m App/KadrRequestClient.m App/KadrSiteSession.m App/KadrArchiveStore.m App/KadrPlayerSurface.m App/KadrPlaybackSession.m -o "$device/Kadr"
node tools/package.js "$version" "$device/Kadr"
printf '%s\n' "$device/Kadr" > .build/device-path
