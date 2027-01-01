#!/bin/sh
# Builds, tests and puts the result on the "source" branch, which phones read. Commit and push main first.
set -e
cd "$(dirname "$0")"
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first."; exit 1; }
git fetch -q origin main source
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main and origin/main differ: pull or push first."; exit 1; }
python3 build.py
for t in tests/*.test.js; do node "$t"; done
tmp=$(mktemp -d); trap 'git worktree remove --force "$tmp/source" 2>/dev/null; rm -rf "$tmp"' EXIT
git worktree add -q --detach "$tmp/source" origin/source
find "$tmp/source" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r public/. LICENSE "$tmp/source/"
git -C "$tmp/source" add -A
git -C "$tmp/source" diff --cached --quiet && { echo "Nothing new."; exit 0; }
git -C "$tmp/source" commit -q -F - <<MSG
Publish $(git log -1 --format='%h %s')

$(git log -1 --format='%(trailers)')
MSG
git -C "$tmp/source" push origin HEAD:source
