#!/bin/sh
set -eu
cd apps/studio/public/examples
for h in 360 720; do
  ffmpeg -loglevel error -y -ss 4 -i ../lunar-orbit.mp4 -t 8 -vf "scale=-2:$h" -c:v libx264 -preset veryfast -crf 23 -g 60 -sc_threshold 0 -c:a aac -b:a 96k -movflags faststart "Orbit-${h}p.mp4"
  ffmpeg -v error -y -i "Orbit-${h}p.mp4" -c copy -hls_time 2 -hls_playlist_type vod "orbit-$h.m3u8"
done
ffmpeg -v error -y -i Orbit-360p.mp4 -vn -c copy -movflags faststart Soundtrack.m4a
cat > orbit.m3u8 <<'M3U'
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1280x720
orbit-720.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=640000,RESOLUTION=640x360
orbit-360.m3u8
M3U
