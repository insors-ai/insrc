import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, statSync, statfsSync, readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { release } from 'node:os';
import { qaNativeParent } from './qa-native-temp.js';
import { qaWait } from './qa-session-panel-fixture.js';
const titles = ['native recovery transfer crashes preserve messages and destination attachment custody', 'transfer staging pins and cleanup survive source retention races'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const r = spawnSync('unshare', ['-Urpf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern=' + title,fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 480000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /# fail 0/);
  });
} else {
const evidence = process.env['INSRC_QA_T18_EVIDENCE_DIR'] ?? 'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T18';
async function actor(input: unknown) {
  const proc = spawn(process.execPath, ['--import','tsx',fileURLToPath(new URL('./qa-transfer-crash-child.ts', import.meta.url)),JSON.stringify(input)], { stdio: ['ignore','pipe','pipe'] });
  const closed = once(proc, 'close'); let pending = '', errors = ''; const lines: any[] = [];
  proc.stdout!.on('data', data => { pending += String(data); for (;;) { const i = pending.indexOf('\n'); if (i < 0) break; const line = pending.slice(0, i); pending = pending.slice(i + 1); if (line) lines.push(JSON.parse(line)); } }); proc.stderr!.on('data', data => { errors += String(data); });
  return { proc, closed, lines, async wait(predicate: (v: any) => boolean) { await qaWait(() => lines.some(predicate) || proc.exitCode !== null || proc.signalCode !== null, 'owned transfer boundary'); const value = lines.find(predicate); assert.ok(value, errors + '\n' + JSON.stringify(lines)); return value; }, async close() { if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL'); return await closed; } };
}
async function cold(metadata: string, action = 'inspect') {
  const child = await actor({ mode: 'cold', metadata, action });
  try { const result = await child.wait(v => v.cold); await child.closed; assert.equal(child.proc.exitCode, 0); return result; } finally { await child.close(); }
}
function digests(m: any) {
  const paths = new Set<string>([m.sourceHead,m.path,m.path + '-wal',m.path + '-shm',...m.refs.map((r: any) => r.path)]);
  for (const root of [m.sessionRoot,m.destination ? join(m.attachmentRoot,m.destination) : '']) if (root && existsSync(root)) for (const p of readdirSync(root)) { const file = join(root,p); if (statSync(file).isFile()) paths.add(file); }
  return [...paths].map(path => existsSync(path) ? { path, bytes: statSync(path).size, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') } : { path, absent: true });
}
function assertWhole(m: any, state: any, committed: boolean) {
  const source = state.rows.filter((r: any) => r.sessionId === 'source');
  const destination = state.rows.filter((r: any) => r.sessionId === state.destination);
  assert.deepEqual(source.map((r: any) => [r.key,r.text,r.origin,r.attachments]), (committed ? [m.rows[1]] : m.rows).map((r: any) => [r.key,r.text,r.origin,r.attachments]));
  assert.equal(destination.length, committed ? 2 : 0);
  if (committed) {
    assert.deepEqual(destination.map((r: any) => [r.text,r.origin]), [[m.rows[0].text,m.rows[0].origin],[m.rows[2].text,m.rows[2].origin]]);
    assert.equal(new Set(destination.map((r: any) => r.key)).size,2);
    assert.deepEqual(state.destinationHashes,m.sourceHashes);
    const receipt = state.status; assert.equal(receipt.kind,'committed'); assert.equal(receipt.moved.length,2); assert.equal(receipt.preparation.files.length,2);
    assert.deepEqual(receipt.preparation.files.map((f: any) => f.hash), m.sourceHashes);
  } else { assert.equal(state.sourceHeadHash,m.sourceHeadHash); assert.deepEqual(state.sourceHashes,m.sourceHashes); }
}
const points = ['reservation:row','reservation:commit-before','reservation:commit-after','reservation:returned',
  'journal:created','journal:writeFile','journal:sync','journal:temp','journal:temp-sync','journal:rename-before','journal:rename-after',
  'head:created','head:write-1','head:sync',
  ...[0,1].flatMap(i => ['created','write-1','write-2','write-3','sync'].map(p => 'attachment-' + i + ':' + p)),
  'attachment-directory:sync-1','attachment-directory:sync-2','transfer:verified','transfer:insert-1','transfer:insert-2','transfer:delete-1','transfer:delete-2','transfer:receipt-row','transfer:commit-before','transfer:commit-after','transfer:receipt-returned','view:before','view:after'];
test(titles[0]!, async () => {
  const reached: any[] = [];
  for (const fault of [false,true]) for (const point of points.filter(p => !fault || /^(journal|head|attachment)/.test(p))) {
    const child = await actor({ mode: 'crash', point, fault }); let metadata = '', m: any;
    try {
      metadata = (await child.wait(v => v.admitted)).metadata; assert.ok(resolve(metadata).startsWith(resolve(qaNativeParent) + sep)); m = JSON.parse(readFileSync(metadata,'utf8'));
      const at = await child.wait(v => v.reached || v.done); assert.equal(at.reached,point,'actually reached ' + point + ' ' + JSON.stringify(at)); m = JSON.parse(readFileSync(metadata,'utf8'));
      if (/^(reservation:(row|commit-before)|transfer:(insert|delete|receipt-row|commit-before))/.test(point)) assert.equal(at.insideTransaction,true);
      if (fault) await child.wait(v => v.done);
      const closed = await child.close(); if (!fault) assert.equal(closed[1],'SIGKILL');
      const before = digests(m), restored = await cold(metadata);
      const committed = ['transfer:commit-after','transfer:receipt-returned','view:before','view:after'].includes(point);
      assertWhole(m,restored.before,committed); assert.equal(restored.before.sourceHeadHash,m.sourceHeadHash); assert.deepEqual(restored.before.sourceHashes,m.sourceHashes);
      if (m.destination) assert.equal(restored.before.destination,m.destination,'cold read retains the reserved destination');
      const resumed = await cold(metadata,'resume');
      if (resumed.result.kind === 'committed') { assertWhole(m,resumed.after,true); assert.equal(resumed.cleanup.sourceDeleted,true); assert.deepEqual(resumed.cleanup.sourceHashes,[null,null]); assert.deepEqual(resumed.cleanup.destinationHashes,m.sourceHashes); }
      else { assert.equal(resumed.result.kind,'retained'); assertWhole(m,resumed.after,false); assert.ok(resumed.after.pins.includes('source')); assert.ok(resumed.after.pins.includes(resumed.after.destination)); }
      if (restored.before.destination) assert.equal(resumed.after.destination,restored.before.destination,'retry cannot allocate another destination');
      reached.push({point,fault,reached:m.reached,insideTransaction:at.insideTransaction,ownerClosed:closed,coldReaderClosed:true,committedBefore:committed,result:resumed.result.kind,destination:resumed.after.destination,rawBefore:before,rawAfter:digests(m),receipt:resumed.result.kind==='committed'?resumed.result:undefined});
    } finally { await child.close(); if (m) rmSync(m.dir,{recursive:true,force:true}); }
  }
  mkdirSync(evidence,{recursive:true}); writeFileSync(join(evidence,'native-transfer-boundaries.json'),JSON.stringify({node:process.version,kernel:release(),filesystemType:statfsSync(qaNativeParent).type,declared:points,cases:reached,scope:'Actual native process loss and reached I/O faults; no provider or physical power-loss claim.'},null,2)+'\n');
});
test(titles[1]!, async () => {
  const cases: any[] = [];
  for (const race of ['claim','change','retain'] as const) {
    const point = race === 'retain' ? 'attachment-0:write-2' : 'transfer:verified';
    const child = await actor({mode:'crash',point,pause:true});let m: any;
    try {
      const metadata = (await child.wait(v=>v.admitted)).metadata;await child.wait(v=>v.reached===point);m=JSON.parse(readFileSync(metadata,'utf8'));
      const concurrent = await cold(metadata,race);
      if(race==='retain') {
        assert.equal(concurrent.result.retained,true);await child.close();
        const retained=await cold(metadata,'retain');assert.equal(retained.result.retained,true);
        const completed=await cold(metadata,'resume');assert.equal(completed.result.kind,'committed');assertWhole(m,completed.after,true);
        cases.push({race,ownerClosed:true,pinsAfterDeath:retained.after.pins,retainedFilesBeforeDeath:concurrent.result.retainedFiles,retainedFilesAfterDeath:retained.result.retainedFiles,destinationHashes:completed.after.destinationHashes,sourceDeleted:true});
      }else{
        writeFileSync(m.release,'resume');const finished=await child.wait(v=>v.done);await child.closed;assert.equal(child.proc.exitCode,0);assert.equal(finished.result.kind,'retained');assert.equal(finished.current,'source');assert.equal(finished.calls,0);if(race==='claim')assert.equal(JSON.parse(readFileSync(metadata,'utf8')).independentClaim,true);
        const after=await cold(metadata);assert.equal(after.before.rows.filter((r:any)=>r.sessionId===m.destination).length,0);assert.equal(after.before.status.kind,'prepared');assert.deepEqual(after.before.sourceHashes,m.sourceHashes);
        cases.push({race,ownerClosed:true,atomicRefusal:true,sourceHashes:after.before.sourceHashes,raw:digests(m)});
      }
    }finally{await child.close();if(m)rmSync(m.dir,{recursive:true,force:true});}
  }
  const late=await actor({mode:'new-view'});let m:any;
  try{const metadata=(await late.wait(v=>v.admitted)).metadata;m=JSON.parse(readFileSync(metadata,'utf8'));const done=await late.wait(v=>v.done);await late.closed;assert.equal(late.proc.exitCode,0);assert.equal(done.result.kind,'committed');assert.notEqual(done.current,done.result.destinationSessionId);assert.equal(done.calls,0);cases.push({race:'new-view',destination:done.result.destinationSessionId,current:done.current,lateReceiptDidNotSwitch:true,ownerClosed:true});}finally{await late.close();if(m)rmSync(m.dir,{recursive:true,force:true});}
  mkdirSync(evidence,{recursive:true});writeFileSync(join(evidence,'native-transfer-retention-races.json'),JSON.stringify({node:process.version,cases},null,2)+'\n');
});
}
