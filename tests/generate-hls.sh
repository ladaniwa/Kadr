#!/bin/sh
# Regenerate the checked-in simulator-only fixture with ffmpeg 7.1. No input files,
# network access, recordings or music. The two AAC tracks are mono and stereo silence.
set -eu
cd "$(dirname "$0")/hls"
encode() {
  name=$1; source=$2; shift 2
  ffmpeg -hide_banner -loglevel error -nostdin -y -f lavfi -i "$source" -t 12 "$@" \
    -f hls -hls_list_size 0 -hls_time 4 -hls_playlist_type vod -hls_segment_filename "$name%d.ts" "$name.m3u8"
}
encode video 'color=c=0x10242c:s=192x108:r=12,drawbox=x=32:y=26:w=128:h=56:color=0x82e2bb:t=3,drawbox=x=82:y=39:w=28:h=30:color=0x82e2bb:t=fill,fade=in:d=1,fade=out:st=10:d=2' \
  -an -pix_fmt yuv420p -c:v libx264 -threads 1 -profile:v baseline -g 48 -sc_threshold 0
encode a 'anullsrc=r=48000:cl=mono' -frames:a 562 -c:a aac -b:a 48k
encode b 'anullsrc=r=48000:cl=stereo' -frames:a 562 -c:a aac -b:a 64k
