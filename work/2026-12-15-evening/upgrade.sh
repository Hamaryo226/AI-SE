#!/bin/sh
set -eu
root=$PWD
candidate=$1
output=$2
mkdir -p "$output"
for v in 0.15.0 0.16.5 0.16.9 0.16.11 0.16.14 0.16.15 0.16.17 0.16.19 0.16.25 0.16.29 0.16.35 0.16.41; do
  f=AI-SE-$v-preview.zip
  src=$root/$f
  if [ "$v" = 0.16.41 ]; then src=$root/g4/$f; fi
  cp "$src" "$output/$f"
  suffix=$(echo "$v" | sed 's/^0\.15\.0$//;s/^0\.16\./-16/')
  node "$candidate/tools/upgrade.mjs" "$src" > "$output/upgrade$suffix.json"
  echo "$v OK"
done
