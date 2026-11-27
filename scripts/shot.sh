#!/bin/bash
# Headless screenshot of a page, WebGL included (software rendering).
# usage: scripts/shot.sh URL OUT.png [WIDTH HEIGHT]
# example: scripts/shot.sh "http://localhost:5173/lineup.html?view=close" /tmp/close.png 1400 1000
W=${3:-1800}; H=${4:-1000}
PROFILE=$(mktemp -d)
timeout 120 google-chrome --headless=new --no-sandbox --disable-gpu-sandbox \
  --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist \
  --user-data-dir="$PROFILE" --window-size=$W,$H --virtual-time-budget=60000 --hide-scrollbars \
  --screenshot="$2" "$1" 2>&1 | grep -E 'written|rror' | grep -v -E 'dbus|SharedImage'
rm -rf "$PROFILE"
