#!/bin/bash
# Meshopt-compress the avatar GLBs after a Blender build (~12 MB -> ~2.5 MB each). The app's GLTFLoader has the
# meshopt decoder (src/three/human.ts). Files that are already compressed are skipped: compressing twice would
# quantize the positions again.
# usage: npm run avatar:compress
set -e
cd "$(dirname "$0")/.."
for sex in female male; do
  f=public/avatar/$sex.glb
  if grep -qa EXT_meshopt_compression "$f"; then
    echo "$f: already compressed"
    continue
  fi
  tmp=$(mktemp --suffix=.glb)
  npx -y @gltf-transform/cli@4.1.1 meshopt "$f" "$tmp"
  mv "$tmp" "$f"
  echo "$f: $(($(stat -c %s "$f") / 1024)) KB"
done
