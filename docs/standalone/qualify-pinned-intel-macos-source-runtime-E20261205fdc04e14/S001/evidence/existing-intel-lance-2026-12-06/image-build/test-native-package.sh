#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/insrc-node/bin:$HOME/.local/bin:$PATH"
cd "$HOME/.insrc/daemon"
native="$HOME/.insrc-intel-lance/native/lancedb.darwin-x64.node"
addon="$PWD/node_modules/@lancedb/lancedb-darwin-x64"
local_binary="$PWD/node_modules/@lancedb/lancedb/dist/lancedb.darwin-x64.node"
test ! -e "$addon"
test ! -e "$local_binary"
test -f "$native"
mkdir "$addon"
trap 'rm -f -- "$addon/package.json" "$addon/lancedb.darwin-x64.node"; rmdir -- "$addon"' EXIT
cp "$native" "$addon/lancedb.darwin-x64.node"
printf '%s\n' '{"name":"@lancedb/lancedb-darwin-x64","version":"0.40.0","main":"lancedb.darwin-x64.node","os":["darwin"],"cpu":["x64"]}' > "$addon/package.json"
node -e 'require("@lancedb/lancedb"); console.log("PASS: native package resolved via LanceDB npm loader")'
cd packages/project-memory
node --import tsx --test --test-force-exit src/__tests__/store-crash.test.ts src/__tests__/store-native.test.ts
