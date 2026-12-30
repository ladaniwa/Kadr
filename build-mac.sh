#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .build
for script in App/*.js; do node --check "$script"; done
xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=16.0 -fobjc-arc -fblocks -Wall -Werror=implicit-function-declaration -Werror=incompatible-pointer-types -Oz \
  -framework Foundation -framework Network -framework UIKit -framework WebKit -framework Security -framework UniformTypeIdentifiers \
  -framework AVFoundation -framework AVFAudio -framework AVKit -framework CoreMedia \
  -Wl,-no_adhoc_codesign -Wl,-headerpad,0x1000 App/main.m App/KadrStore.m App/KadrNetworkGuard.m App/KadrPlaybackSession.m -o .build/Kadr
node tools/package.js
