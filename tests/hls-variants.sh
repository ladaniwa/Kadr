#!/bin/sh
# Optional fixture regeneration with FFmpeg/libx264. No downloads or audio.
set -eu
cd "$(dirname "$0")/hls"
for height in 360 720; do
  width=$((height*16/9))
  ffmpeg -nostdin -loglevel error -y -f lavfi -i "color=c=0x163756:s=${width}x${height}:r=12:d=12" \
    -vf "geq=lum='if(lte(abs(hypot(X-W/2,Y-H/2)-H/4),H/100),230,lum(X,Y))':cb=128:cr=128,drawbox=x=0:y=0:w=iw:h=ih:color=yellow:t=6" \
    -an -c:v libx264 -threads 1 -pix_fmt yuv420p -profile:v baseline -level:v 3.1 -g 48 -sc_threshold 0 \
    -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_filename "v$height-%d.ts" "v$height.m3u8"
done
