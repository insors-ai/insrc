#!/bin/bash
# usage: run.sh <tree> <files-list> <out-file>
export PATH=/home/subho/.nvm/versions/node/v22.22.1/bin:$PATH
out=$3
while read -r f; do
  if [ ! -f "$1/$f" ]; then echo "$f absent" >> "$out"; continue; fi
  tap=$(cd "$1" && timeout 120 node --import tsx --test --test-force-exit --test-reporter=tap "$f" 2>&1 < /dev/null)
  code=$?
  counts=$(printf '%s\n' "$tap" | awk '/^# (tests|pass|fail|cancelled|skipped) /{printf "%s=%s ", $2, $3}')
  echo "$f exit=$code $counts" >> "$out"
  printf '%s\n' "$tap" | grep -E '^ *not ok ' | sed -E 's/^( *)not ok [0-9]+ - /\1    not ok: /' >> "$out" || true
done < "$2"
