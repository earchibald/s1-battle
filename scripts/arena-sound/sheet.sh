#!/bin/bash
# Contact sheet of spectrograms (log frequency, 0-2 s scale shown per file) for a set of arena sounds, to eyeball
# onsets, tails, tonal content and stray music or voices.
#   bash scripts/arena-sound/sheet.sh <audioDir> <outPng> name_prefix...
set -e
DIR=$1; OUT=$2; shift 2
TMP=$(mktemp -d)
for p in "$@"; do
  for f in "$DIR"/${p}_*.mp3; do
    n=$(basename "$f" .mp3)
    ffmpeg -v error -y -i "$f" -lavfi "showspectrumpic=s=320x110:legend=0:fscale=log:color=intensity:scale=log,format=rgb24" "$TMP/$n.spec.png"
    ffmpeg -v error -y -i "$f" -lavfi "aformat=channel_layouts=mono,showwavespic=s=320x40:colors=white:scale=lin" "$TMP/$n.wave.png"
    magick "$TMP/$n.wave.png" -background black -flatten "$TMP/$n.spec.png" -append -font "/System/Library/Fonts/Supplemental/Arial Bold.ttf" -fill white -pointsize 12 -gravity northwest -annotate +4+2 "$n" "$TMP/$n.png"
  done
done
montage "$TMP"/*_[0-9].png -tile 3x -geometry +3+3 -background '#333' "$OUT"
rm -rf "$TMP"
