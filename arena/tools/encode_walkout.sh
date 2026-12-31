#!/bin/sh
# The films of the walk-in, from the frames tools/render_walkout.py saves (fps 60, supersample 1, warm 0).
# usage: sh tools/encode_walkout.sh <frames dir> <av1|hevc|h264> <out.mp4>
# e.g.   pc60 av1 src/walkout/walkout-pc.av1.mp4 ; phone60 hevc src/walkout/walkout-phone.hevc.mp4
# Two parts: the first 4.2 seconds, which everyone sees, get the bits; after that the live arena has taken
# over on most machines. If the size or codec level changes, change the codec strings in src/walkout-ui.js.
set -e
CUT=252; ALL=612; T=$(mktemp -d)
PIC="crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,hqdn3d=1.2:1:2.5:2.5,scale=out_color_matrix=bt709:out_range=tv"
TAG="-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -an"
part() { # start count quality out
  case "$K" in
    av1) C="-pix_fmt yuv420p10le -c:v libsvtav1 -preset 4 -crf $3 -g 300 -svtav1-params tune=0"; F="$PIC" ;;
    hevc) C="-pix_fmt yuv420p10le -c:v libx265 -preset medium -crf $3 -tag:v hvc1 -x265-params log-level=error:aq-mode=3:keyint=300"; F="$PIC" ;;
    h264) C="-pix_fmt yuv420p -r 30 -c:v libx264 -preset veryfast -profile:v high -crf $3"; F="select='not(mod(n,2))',setpts=N/30/TB,$PIC" ;;
  esac
  ffmpeg -v error -y -framerate 60 -start_number "$1" -i "$D/f%04d.png" -frames:v $([ "$K" = h264 ] && echo $(($2 / 2)) || echo "$2") -vf "$F" $C $TAG "$4"
}
D="$1"; K="$2"
case "$K" in av1) A=${QA:-48}; B=${QB:-55} ;; hevc) A=${QA:-28}; B=${QB:-32} ;; h264) A=${QA:-27}; B=${QB:-31} ;; esac
part 0 $CUT "$A" "$T/a.mp4"; part $CUT $((ALL - CUT)) "$B" "$T/b.mp4"
printf "file '%s'\nfile '%s'\n" "$T/a.mp4" "$T/b.mp4" > "$T/l.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$T/l.txt" -c copy $([ "$K" = hevc ] && echo "-tag:v hvc1") -movflags +faststart "$3"
rm -r "$T"
