#!/bin/sh
# Simulator-only fixture, generated from geometry and silent audio.
# Usage: sh tests/generate-hls.sh [output-directory] (defaults to tests/hls).
# Same FFmpeg/libx264 version and architecture are needed for byte-for-byte output.
set -eu
export LC_ALL=C
out=${1:-"$(dirname "$0")/hls"}
mkdir -p "$out"
cd "$out"
work=$(mktemp -d)
trap 'rm -rf "$work"' 0
trap 'exit 1' HUP INT TERM

encode() {
  name=$1; shift
  ffmpeg -hide_banner -loglevel error -nostdin -y -filter_threads 1 "$@" -t 12 \
    -f hls -hls_list_size 0 -hls_time 4 -hls_playlist_type vod -hls_segment_filename "$name%d.ts" "${name%-}.m3u8"
}

# Keep the original 108p calibration pattern for old simulator checks.
encode video -f lavfi -i 'color=c=0x10242c:s=192x108:r=12,drawbox=x=32:y=26:w=128:h=56:color=0x82e2bb:t=3,drawbox=x=82:y=39:w=28:h=30:color=0x82e2bb:t=fill,fade=in:d=1,fade=out:st=10:d=2' \
  -an -pix_fmt yuv420p -c:v libx264 -threads 1 -profile:v baseline -level:v 1.0 -g 48 -sc_threshold 0

# An actual circle of equal horizontal and vertical diameter detects stretching;
# the bright perimeter detects cropping. Proportions match the checked-in B8 ladder.
geometry() {
  node - "$1" "$2" > "$work/frame.ppm" <<'JS'
const [w,h]=process.argv.slice(2).map(Number),pixels=Buffer.alloc(w*h*3);
const border=h/60,radius=h/4,half=h/90;
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const edge=Math.min(x,w-1-x,y,h-1-y)<border;
  const d=(x-(w-1)/2)**2+(y-(h-1)/2)**2;
  const ring=d>=(radius-half)**2 && d<=(radius+half)**2;
  const c=edge?[255,255,0]:ring?[240,240,240]:[32,32,32];
  const i=(y*w+x)*3;pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2];
}
process.stdout.write('P6\n'+w+' '+h+'\n255\n');
process.stdout.write(pixels);
JS
}
for height in 360 720; do
  geometry "$((height * 16 / 9))" "$height"
  encode "v$height-" -loop 1 -framerate 12 -i "$work/frame.ppm" \
    -an -vf setsar=1 -pix_fmt yuv420p -c:v libx264 -threads 1 -profile:v baseline -level:v 3.1 -g 48 -sc_threshold 0
done

# Both audio renditions are synthetic silence, exactly three four-second segments.
encode a -f lavfi -i 'anullsrc=r=48000:cl=mono' -frames:a 562 -c:a aac -threads 1 -b:a 48k
encode b -f lavfi -i 'anullsrc=r=48000:cl=stereo' -frames:a 562 -c:a aac -threads 1 -b:a 64k

cat > master.m3u8 <<'EOF'
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Audio A",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,CHANNELS="1",URI="a.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Audio B",LANGUAGE="ru",DEFAULT=NO,AUTOSELECT=YES,CHANNELS="2",URI="b.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="captions",NAME="English captions",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,FORCED=NO,URI="captions.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=120000,RESOLUTION=192x108,CODECS="avc1.42c00a,mp4a.40.2",AUDIO="audio",SUBTITLES="captions",CLOSED-CAPTIONS=NONE
video.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=130000,RESOLUTION=640x360,CODECS="avc1.42c01f,mp4a.40.2",AUDIO="audio",SUBTITLES="captions",CLOSED-CAPTIONS=NONE
v360.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=155000,RESOLUTION=1280x720,CODECS="avc1.42c01f,mp4a.40.2",AUDIO="audio",SUBTITLES="captions",CLOSED-CAPTIONS=NONE
v720.m3u8
EOF

cat > captions.m3u8 <<'EOF'
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:4.000,
caption0.vtt
#EXTINF:4.000,
caption1.vtt
#EXTINF:4.000,
caption2.vtt
#EXT-X-ENDLIST
EOF
for i in 0 1 2; do
  printf 'WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:126000\n\n00:00:%02d.000 --> 00:00:%02d.800\nLens %d\n' \
    "$((4 * i))" "$((4 * i + 3))" "$((i + 1))" > "caption$i.vtt"
done
