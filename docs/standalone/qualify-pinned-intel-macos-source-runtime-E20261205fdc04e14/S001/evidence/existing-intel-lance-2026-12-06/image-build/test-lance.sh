#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/insrc-node/bin:$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
work=$(cd -- "$(dirname -- "$0")" && pwd)
cd "$work"
test "$(uname -m)" = x86_64
test "$(node -p 'process.version')" = v22.22.1
xcode-select -p
df -h .
if ! command -v rustup >/dev/null; then
  curl -fLsS https://sh.rustup.rs -o rustup-init.sh
  bash rustup-init.sh -y --profile minimal --default-toolchain none --no-modify-path
fi
if [[ ! -x "$work/protoc/bin/protoc" ]]; then
  curl -fLsS --retry 2 https://github.com/protocolbuffers/protobuf/releases/download/v36.2/protoc-36.2-osx-x86_64.zip -o protoc.zip
  printf '%s  %s\n' 228cc7add4616cc14ca5e80dee83209d44449a7aee95a914ae748fa374efb078 protoc.zip | shasum -a 256 -c
  unzip -oq protoc.zip -d protoc
fi
export PATH="$work/protoc/bin:$PATH"
export PROTOC="$work/protoc/bin/protoc"
protoc --version
if [[ ! -d source/.git ]]; then
  git clone --depth 1 --branch v0.40.0 https://github.com/lancedb/lancedb.git source
fi
cd source
git log -1 --oneline
git describe --tags --exact-match
rustup toolchain install 1.97.0 --profile minimal
rustc --version
export CARGO_BUILD_JOBS=3
export CARGO_TARGET_DIR="$work/cargo-target"
cd nodejs
npx --yes pnpm@11.1.1 install --frozen-lockfile --ignore-scripts
npx --yes pnpm@11.1.1 exec napi build --platform --profile ci --target x86_64-apple-darwin --output-dir "$work/native"
binary="$work/native/lancedb.darwin-x64.node"
test -f "$binary"
file "$binary"
shasum -a 256 "$binary"
cd "$HOME/.insrc/daemon"
node -e 'if (require("./node_modules/@lancedb/lancedb/package.json").version !== "0.40.0") process.exit(1)'
destination="$PWD/node_modules/@lancedb/lancedb/dist/lancedb.darwin-x64.node"
test ! -e "$destination"
cp "$binary" "$destination"
trap 'rm -f -- "$destination"' EXIT
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from '@lancedb/lancedb';
const dir = await mkdtemp(join(tmpdir(), 'insrc-intel-lance-'));
try {
  const conn = await connect(dir);
  const table = await conn.createTable('test_vectors', [
    {id: 1, vector: [1, 0, 0], text: 'first'},
    {id: 2, vector: [0, 1, 0], text: 'second'},
  ]);
  const [result] = await table.vectorSearch([1, 0, 0]).limit(1).toArray();
  assert.equal(Number(result.id), 1);
  table.close();
  conn.close();
  const reopened = await connect(dir);
  const persisted = await reopened.openTable('test_vectors');
  assert.equal(await persisted.countRows(), 2);
  persisted.close();
  reopened.close();
  console.log('PASS: Intel LanceDB load, write, vector search, close and reopen');
} finally {
  await rm(dir, { recursive: true, force: true });
}
JS
npm run test:memory
