#!/bin/sh
# Run from the repository root. Only use pinned archives, in fresh local directories.
set -eu
root=$PWD
zip=g4/AI-SE-0.16.41-preview.zip
shasum -a 256 -c "$zip.sha256"
out=$(mktemp -d)
unzip -q "$zip" -d "$out/candidate"
cd "$out/candidate"
node tools/label-history.mjs "$root" > "$out/labels.json"
cmp "$root/g4/evidence/labels.json" "$out/labels.json"
for version in 0.15.0 0.16.5 0.16.9 0.16.11 0.16.14 0.16.15 0.16.17 0.16.19 0.16.25 0.16.29 0.16.35; do
  suffix=$(echo "$version" | sed 's/^0\.15\.0$//;s/^0\.16\./-16/')
  node tools/upgrade.mjs "$root/AI-SE-$version-preview.zip" > "$out/upgrade$suffix.json"
  cmp "evidence/upgrade$suffix.json" "$out/upgrade$suffix.json"
  echo "$version OK"
done
