#!/bin/sh
# Start from the immutable v0.16.41 ZIP, then compare the regenerated package byte for byte.
set -eu
qa=$PWD/work/2026-12-15-evening
out=$(mktemp -d)
echo "Local results $out"
zip=AI-SE-0.16.42-preview.zip
shasum -a 256 -c "$qa/$zip.sha256"
shasum -a 256 -c work/2026-12-15-retest/evidence/files.sha256
node "$qa/prepare.mjs" "$out/candidate"
node "$qa/rebuild.mjs" "$out/candidate" > "$out/relay.json"
cmp "$out/relay.json" "$qa/evidence/relay.json"
sh "$qa/upgrade.sh" "$out/candidate" "$out/up" > "$out/upgrade.log"
cmp "$out/upgrade.log" "$qa/evidence/upgrade.log"
node "$qa/finish.mjs" "$out/candidate" "$out/up"
(
  cd "$out/candidate"
  node tools/label-history.mjs ../up > ../labels.json
  cmp "$qa/evidence/labels.json" ../labels.json
  node tools/verify.mjs > ../local.json
  cp ../local.json evidence/local.json
  node tools/pack.mjs "../$zip" > ../pack.json
)
cmp "$out/$zip" "$qa/$zip"
echo "Byte-for-byte rebuild OK"
shasum -a 256 "$out/$zip" | cut -d ' ' -f1
