#!/bin/sh
set -eu
git status --short -uall -- . ':!g4' | cmp - g4/evidence/initial.status
grep -v '  STATUS.md$' g4/evidence/initial.sha256 | shasum -a 256 -c - 
test "$(sed '3,9d' STATUS.md | shasum -a 256 | cut -d ' ' -f1)" = "$(awk '$2=="STATUS.md" {print $1}' g4/evidence/initial.sha256)"
echo 'STATUS.md before insertion: OK'
git diff --check
