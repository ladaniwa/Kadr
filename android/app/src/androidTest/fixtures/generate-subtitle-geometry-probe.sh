#!/usr/bin/env bash
# Original geometric video, silent AAC and two original technical caption lines.
# Test-only fixture. Never ships in the app or depends on user media.
set -euo pipefail
out=${1:-"$(cd "$(dirname "$0")/../assets" && pwd)/subtitle-geometry-probe.mp4"}
tmp=$(mktemp -d)
trap 'rm -f "$tmp/cue.srt"; rmdir "$tmp"' EXIT
cat > "$tmp/cue.srt" <<'SRT'
1
00:00:02,000 --> 00:00:43,000
Kadr test: blue rectangle.
Keep captions in the frame.
SRT
ffmpeg -v error -nostdin -y \
  -f lavfi -i 'color=color=0x17253a:size=192x108:rate=8:duration=48,drawbox=x=19:y=20:w=71:h=39:color=0x689fcf:t=fill' \
  -f lavfi -i 'anullsrc=r=24000:cl=mono:d=48' -f srt -i "$tmp/cue.srt" \
  -map 0:v:0 -map 1:a:0 -map 2:s:0 -c:v libx264 -threads:v 1 -profile:v baseline -level:v 2.0 \
  -pix_fmt yuv420p -g 16 -crf 29 -c:a aac -b:a 14k -c:s mov_text \
  -metadata:s:a:0 language=eng -metadata:s:s:0 language=eng -disposition:s:0 0 \
  -fflags +bitexact -flags:v +bitexact -flags:a +bitexact -map_metadata -1 -movflags +faststart "$out"
