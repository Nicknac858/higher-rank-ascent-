#!/bin/sh
# The light 60 frames-a-second films of the walkout, from the frames tools/render_walkout.py saves (fps 60, supersample 1, warm 0).
# usage: sh tools/encode_walkout.sh <frames dir> <av1|hevc> <out.mp4>
# e.g.   pc60 av1 src/walkout/walkout-pc.av1.mp4 ; phone60 hevc src/walkout/walkout-phone.hevc.mp4
# If the size or codec level changes, change the codec strings in src/walkout-ui.js to match.
set -e
if [ "$2" = av1 ]; then K="-c:v libsvtav1 -preset 4 -crf 46 -g 300 -svtav1-params tune=0"
else K="-c:v libx265 -preset slow -crf 27.8 -tag:v hvc1 -x265-params log-level=error:aq-mode=3:keyint=300"; fi
ffmpeg -y -framerate 60 -i "$1/f%04d.png" -frames:v 612 \
  -vf "crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le" \
  $K -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart -an "$3"
