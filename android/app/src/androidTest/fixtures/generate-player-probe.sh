#!/usr/bin/env bash
# Original technical fixture, never packaged with or offered as a sample in the app.
# FFmpeg only: generated rectangle on navy, independent quiet steady test signals and an original cue.
# Usage: bash generate-player-probe.sh [destination.mp4]
set -euo pipefail
out=${1:-"$(cd "$(dirname "$0")/../assets" && pwd)/player-tracks-probe.mp4"}
tmp=$(mktemp -d)
trap 'rm -f "$tmp/cue.srt"; rmdir "$tmp"' EXIT
cat > "$tmp/cue.srt" <<'SRT'
1
00:00:02,000 --> 00:00:43,000
Kadr test: blue rectangle.
SRT
ffmpeg -v error -nostdin -y \
  -f lavfi -i 'color=color=0x17253a:size=192x108:rate=8:duration=48,drawbox=x=19:y=20:w=71:h=39:color=0x689fcf:t=fill' \
  -f lavfi -i 'sine=frequency=305:sample_rate=24000:duration=48,volume=0.06' \
  -f lavfi -i 'sine=frequency=505:sample_rate=24000:duration=48,volume=0.06' \
  -f srt -i "$tmp/cue.srt" -map 0:v:0 -map 1:a:0 -map 2:a:0 -map 3:s:0 \
  -c:v libx264 -threads:v 1 -profile:v baseline -level:v 2.0 -pix_fmt yuv420p -g 16 -crf 29 \
  -c:a aac -b:a 14k -c:s mov_text -metadata:s:a:0 language=eng -metadata:s:a:1 language=rus \
  -metadata:s:s:0 language=eng -disposition:a:0 default -disposition:a:1 0 -disposition:s:0 0 \
  -fflags +bitexact -flags:v +bitexact -flags:a +bitexact -map_metadata -1 -movflags +faststart "$out"
