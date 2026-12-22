/** Owned visual QA only; this does not qualify or activate the product. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {withSpecializedOwnership} from '../../../../../scripts/test-harness/specialized.mjs';
const root=fileURLToPath(new URL('../../../../../',import.meta.url));
let owner;
await withSpecializedOwnership(root,async execute=>{
 owner=JSON.parse(readFileSync(join(root,'.insrc/tmp/test-harness/active/run.json'),'utf8'));
 const r=await execute([fileURLToPath(new URL('static-preview.mjs',import.meta.url))],fileURLToPath(new URL('preview.log',import.meta.url)));
 assert.equal(r.code,0,'Inspect preview.log');
});
const cleanup=JSON.parse(readFileSync(join(owner.workspace,'cleanup.json'),'utf8'));
assert.equal(cleanup.confirmedClosed,true);
writeFileSync(new URL('preview-owner.json',import.meta.url),JSON.stringify({runId:owner.runId,cleanup,purpose:'Draft companion visual QA only; no product qualification or activation.'},null,2)+'\n');
