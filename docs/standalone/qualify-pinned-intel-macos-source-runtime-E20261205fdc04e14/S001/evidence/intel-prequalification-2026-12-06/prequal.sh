#!/bin/bash
set -euo pipefail
qroot="$1"
export HOME="$qroot/home" TMPDIR="$qroot"
unset NODE_OPTIONS NODE_PATH
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$qroot/pre-source"
/usr/bin/git status --porcelain > "$qroot/pre-source-status.txt"
test ! -s "$qroot/pre-source-status.txt"
/usr/bin/git rev-parse HEAD > "$qroot/pre-source-commit.txt"
mkdir -p "$qroot/bootstrap/scripts" "$qroot/bootstrap/src/assets"
for name in provision-node-runtime.sh node-runtime-archive.sh node-runtime-env.sh node-runtime-policy.mjs node-runtime-store.mjs source-selection-env.sh; do cp "scripts/$name" "$qroot/bootstrap/scripts/$name"; done
cp src/assets/node-runtime-policy.json "$qroot/bootstrap/src/assets/node-runtime-policy.json"
/Users/subho/.local/insrc-node/bin/node --input-type=module - "$qroot" <<'JS'
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const root=process.argv[2];
const {renderNodeRuntimeShell}=await import(pathToFileURL(root+'/bootstrap/scripts/node-runtime-policy.mjs'));
const p=JSON.parse(fs.readFileSync(root+'/bootstrap/src/assets/node-runtime-policy.json'));
p.targets['darwin-x64'].enabled=true;p.targets['darwin-x64'].qualification='docs/plans/node-runtime-evidence/qualification-darwin-x64.md';
fs.writeFileSync(root+'/bootstrap/src/assets/node-runtime-policy.json',JSON.stringify(p,null,2)+'\n');
fs.writeFileSync(root+'/bootstrap/scripts/node-runtime-policy.sh',renderNodeRuntimeShell(p));
JS
. "$qroot/bootstrap/scripts/node-runtime-env.sh"
insrc_source_toolchain "$qroot/bootstrap/scripts" "$HOME/.insrc" "$qroot/node-v22.22.1-darwin-x64.tar.gz" bootstrap
printf '%s\n' "$NODE_BIN" > "$qroot/owned-node.txt"
printf '%s\n' "$NPM_CLI" > "$qroot/owned-npm.txt"
for name in node npm; do
 printf '#!/bin/sh\nprintf "%%s\\n" "%s" >> "%s/hostile-used"\nexit 99\n' "$name" "$qroot" > "$qroot/hostile/$name"
 chmod 700 "$qroot/hostile/$name"
done
export PATH="${NODE_BIN%/node}:$qroot/hostile:/usr/bin:/bin:/usr/sbin:/sbin"
export CXXFLAGS=-std=c++17 npm_config_script_shell="$qroot/lifecycle-shell.py" INSRC_QUALIFICATION_ROOT="$qroot"
"$NODE_BIN" -p 'JSON.stringify({node:process.versions.node,npm:process.env.npm_execpath,abi:process.versions.modules,executable:process.execPath,platform:process.platform,arch:process.arch})' > "$qroot/pre-runtime.json"
"$NODE_BIN" "$NPM_CLI" --version > "$qroot/pre-npm-version.txt"
"$NODE_BIN" "$NPM_CLI" ci --no-fund --no-audit
"$NODE_BIN" "$NPM_CLI" run build
"$NODE_BIN" out/bin/insrc-runtime-smoke.js > "$qroot/pre-native-smoke.json"
"$NODE_BIN" --input-type=module - "$qroot" <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.argv[2],node=fs.readFileSync(root+'/owned-node.txt','utf8').trim(),npm=fs.readFileSync(root+'/owned-npm.txt','utf8').trim();
const records=fs.readFileSync(root+'/lifecycle.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
assert(records.length>0);
for(const r of records){assert.equal(r.npmNode,node);assert.equal(r.npmCli,npm);assert.equal(r.pathNode,node);assert.equal(r.nodeOptions,null);assert.equal(r.nodePath,null);}
assert(!fs.existsSync(root+'/hostile-used'));
const runs=fs.readdirSync(''+root+'/pre-source/.insrc/tmp/test-harness/runs').map(n=>root+'/pre-source/.insrc/tmp/test-harness/runs/'+n);
const builds=runs.filter(p=>fs.existsSync(p+'/prepared.json'));
assert.equal(builds.length,1);
const cleanup=JSON.parse(fs.readFileSync(builds[0]+'/cleanup.json'));assert.equal(cleanup.confirmedClosed,true);
const prepared=JSON.parse(fs.readFileSync(builds[0]+'/prepared.json'));assert.equal(prepared.runtimeExecutable,node);
fs.writeFileSync(root+'/pre-evidence-summary.json',JSON.stringify({lifecycleCount:records.length,ownedNode:node,ownedNpm:npm,buildRun:builds[0],confirmedClosed:cleanup.confirmedClosed,native:JSON.parse(fs.readFileSync(root+'/pre-native-smoke.json'))},null,2)+'\n');
JS
