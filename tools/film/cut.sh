#!/usr/bin/env bash
# Cuts the shots from film.mjs into the title films: tools/film/cut.sh ROLLS wide|tall [av1|h264|still]
# Shots melt into each other. The end melts into the opening shot, whose first moments are left off the front, so the loop has no seam.
set -euo pipefail
rolls=$1 shape=$2 what=${3:-all} out="$(cd "$(dirname "$0")/../.." && pwd)/public/title" fade=0.6
mkdir -p "$out"; cd "$(dirname "$0")"
mapfile -t shots < <(node -e 'import("./shots.mjs").then((m) => { for (const s of [...m.SHOTS, m.SHOTS[0]]) console.log(s.id, s.secs); })')
in=() graph='' last='[0:v]' at=0
for i in "${!shots[@]}"; do
  read -r id secs <<<"${shots[$i]}"; in+=(-i "$rolls/$id-$shape.mkv")
  if ((i > 0)); then at=$(awk "BEGIN { print $at - $fade }"); graph+="$last[$i:v]xfade=transition=fade:duration=$fade:offset=$at[x$i];"; last="[x$i]"; fi
  at=$(awk "BEGIN { print $at + $secs }")
done
end=$(awk "BEGIN { print $at - $secs + $fade }") # the last shot is only there to melt into
graph+="${last}trim=start=$fade:end=$end,setpts=PTS-STARTPTS"
[ "$shape" = wide ] && small=1280:720 || small=720:1280
quiet=(-hide_banner -loglevel error -y)
if [ "$what" = all ] || [ "$what" = av1 ]; then ffmpeg "${quiet[@]}" "${in[@]}" -filter_complex "$graph,format=yuv420p10le[v]" -map '[v]' -an -c:v libsvtav1 -preset 5 -crf "${CRF:-52}" -g 150 -svtav1-params tune=0 "$out/$shape.webm"; fi
if [ "$what" = all ] || [ "$what" = h264 ]; then ffmpeg "${quiet[@]}" "${in[@]}" -filter_complex "$graph,scale=$small:flags=lanczos,format=yuv420p[v]" -map '[v]' -an -c:v libx264 -preset slow -crf "${CRF:-27}" -maxrate 4M -bufsize 8M -g 150 -movflags +faststart "$out/$shape.mp4"; fi
if [ "$what" = all ] || [ "$what" = still ]; then ffmpeg "${quiet[@]}" "${in[@]}" -filter_complex "$graph,format=yuv420p[v]" -map '[v]' -frames:v 1 -c:v libwebp -quality 80 "$out/$shape.webp"; fi
