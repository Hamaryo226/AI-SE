#!/bin/bash
set -euxo pipefail
root="$PWD"
scripts="$root/g4/independent"
e=$(mktemp -d /private/tmp/g4-output.XXXXXXXX)
echo "Evidence: $e"
exec >"$e/run.log" 2>&1
cp "$scripts/inventory.mjs" "$scripts/confirm.mjs" "$e/"
zip=AI-SE-0.16.41-preview.zip
old=AI-SE-0.16.35-preview.zip
date -u
node -v
node -e 'require("node:assert/strict").equal(process.versions.node.split(".")[0],"24")'
printf '%s  %s\n' 170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f "g4/$zip" | shasum -a 256 -c -
work=$(mktemp -d /private/tmp/g4-repro.XXXXXXXX)
cd "$work"
mkdir home tmp candidate
export HOME="$work/home" TMPDIR="$work/tmp"
cd candidate
unzip -q "$root/g4/$zip"
node tools/pack.mjs | tee "$e/pack.json"
cmp "$root/g4/$zip" "$zip"
shasum -a 256 "$zip"
node -e 'const {release,trials,labLinked,files}=require("./evidence/local.json"); console.log({release,trials,labLinked,testFiles:files.length})'
node g1/run.mjs >"$e/g1.json"
node g2/mutations.mjs >"$e/mutations.tap"
node g2/children.mjs >"$e/children.json"
node tools/deploy.mjs >"$e/deploy.json"
node tools/hook-assurance.mjs >"$e/hooks.json"
printf '%s  %s\n' 35a38021f2dc850a1fc5cd732de6697ba7031b1bbbe434674cf09638e77f95f1 "$root/$old" | shasum -a 256 -c -
node tools/upgrade.mjs "$root/$old" >"$e/upgrade.json"
node --test --test-reporter=tap test/*.test.mjs >"$e/regression.tap"
tail -9 "$e/regression.tap"
date -u
node "$e/inventory.mjs" >"$e/inventory.json"
node "$e/confirm.mjs" >"$e/confirm.json"
