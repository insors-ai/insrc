import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const socket = process.env['INSRC_MANAGED_TEMP_APFS_GUEST_AGENT'];
const guestNode = process.env['INSRC_MANAGED_TEMP_APFS_GUEST_NODE'] ?? '/Users/subho/.local/insrc-node/bin/node';

async function guestCall(command: object): Promise<Record<string, unknown>> {
  assert.ok(socket);
  return new Promise((resolve, reject) => {
    const connection = createConnection(socket);
    let response = '';
    connection.setTimeout(10_000, () => connection.destroy(new Error('APFS guest agent timed out')));
    connection.once('error', reject);
    connection.once('connect', () => connection.write(JSON.stringify(command) + '\n'));
    connection.on('data', (data: Buffer) => {
      response += data.toString('utf8');
      if (response.length > 2 * 1024 * 1024) connection.destroy(new Error('APFS guest response exceeded its bound'));
      if (!response.includes('\n')) return;
      connection.end();
      try {
        const parsed = JSON.parse(response) as { error?: unknown; return?: Record<string, unknown> };
        if (parsed.error !== undefined || parsed.return === undefined) throw new Error('APFS guest request failed: ' + JSON.stringify(parsed));
        resolve(parsed.return);
      } catch (error) { reject(error); }
    });
    connection.once('end', () => { if (!response.includes('\n')) reject(new Error('APFS guest closed without a response')); });
  });
}

async function guestScript(script: string, budgetSeconds = 120): Promise<string> {
  // The agent retains this guardian until wait/close. It bounds and drains the
  // guest shell's own process group even if the host loses its test connection.
  const guardian = `import os,signal,subprocess,sys,tempfile,plistlib
fixture=tempfile.mkdtemp(prefix='insrc-apfs-qualification-',dir='/private/var/tmp')
environment=dict(os.environ,INSRC_APFS_FIXTURE_ROOT=fixture)
process=subprocess.Popen(['/bin/bash','-s'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,env=environment)
timedout=False
try:
 output,errors=process.communicate(sys.stdin.buffer.read(),timeout=${budgetSeconds})
except subprocess.TimeoutExpired:
 timedout=True
 os.killpg(process.pid,signal.SIGKILL)
 output,errors=process.communicate()
sys.stdout.buffer.write(output)
sys.stderr.buffer.write(errors)
if timedout:
 sys.stderr.write('APFS fixture exceeded its guest budget; process group drained.\\n')
 for name in ['foreign-attach.plist','attach.plist']:
  attachment=fixture+'/control/'+name
  if os.path.exists(attachment):
   device=plistlib.load(open(attachment,'rb'))['system-entities'][0]['dev-entry']
   cleanup=subprocess.run(['/usr/bin/hdiutil','detach',device],capture_output=True,timeout=10)
   sys.stderr.buffer.write(cleanup.stdout+cleanup.stderr)
 sys.exit(124)
sys.exit(process.returncode)
`;
  const started = await guestCall({ execute: 'guest-exec', arguments: {
    path: '/usr/bin/python3', arg: ['-c', guardian], 'input-data': Buffer.from(script).toString('base64'), 'capture-output': true,
  } });
  assert.equal(typeof started['pid'], 'number');
  for (;;) {
    const result = await guestCall({ execute: 'guest-exec-status', arguments: { pid: started['pid'] } });
    if (result['exited']) {
      const stdout = Buffer.from(String(result['out-data'] ?? ''), 'base64').toString('utf8');
      const stderr = Buffer.from(String(result['err-data'] ?? ''), 'base64').toString('utf8');
      assert.notEqual(result['out-truncated'], true, 'Native evidence was truncated');
      assert.notEqual(result['err-truncated'], true, 'Native errors were truncated');
      assert.equal(result['exitcode'], 0, stdout + stderr);
      return stdout;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}

test('native APFS sampling distinguishes scope quota and sibling-container exhaustion', {
  skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
  timeout: 180_000,
}, async t => {
  assert.ok(guestNode.startsWith('/') && !guestNode.includes("'"));
  const base = new URL('../../native/', import.meta.url);
  const probe = await readFile(new URL('managed-temp-removal/darwin.c', base));
  const control = await readFile(new URL('managed-temp-removal/darwin-control.h', base));
  const discovery = await readFile(new URL('managed-temp-removal/discovery.h', base));
  const darwinDiscovery = await readFile(new URL('managed-temp-removal/darwin-discovery.h', base));
  const tree = await readFile(new URL('managed-temp-removal/darwin-tree.h', base));
  const broker = await readFile(new URL('managed-temp-removal/darwin-broker.h', base));
  const batch = await readFile(new URL('managed-temp-removal/darwin-batch.h', base));
  const proof = await readFile(new URL('managed-temp-removal/darwin-proof.h', base));
  const deployment = await readFile(new URL('managed-temp-removal/darwin-deployment.h', base));
  const observer = await readFile(new URL('darwin-lifecycle/identity.c', base));
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/managed-temp-apfs-guest.ts', import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', target: 'node22', write: false,
  });
  const output = bundled.outputFiles[0];
  assert.ok(output);
  const sourceFingerprint = createHash('sha256').update(probe).update(control).update(discovery).update(darwinDiscovery).update(tree).update(broker).update(batch).update(proof).update(deployment).update(observer).update(output.contents).digest('hex');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const script = `set -euo pipefail
fixture="$INSRC_APFS_FIXTURE_ROOT"
chmod 755 "$fixture"
mkdir -p "$fixture/out/bin" "$fixture/work/shared" "$fixture/control" "$fixture/filler" "$fixture/scope" "$fixture/control-home"
chown subho:staff "$fixture/control-home"
chmod 700 "$fixture/control-home"
printf '%s' '${probe.toString('base64')}' | base64 -D > "$fixture/control/probe.c"
printf '%s' '${control.toString('base64')}' | base64 -D > "$fixture/control/darwin-control.h"
printf '%s' '${discovery.toString('base64')}' | base64 -D > "$fixture/control/discovery.h"
printf '%s' '${darwinDiscovery.toString('base64')}' | base64 -D > "$fixture/control/darwin-discovery.h"
printf '%s' '${observer.toString('base64')}' | base64 -D > "$fixture/control/observer.c"
printf '%s' '${Buffer.from(output.contents).toString('base64')}' | base64 -D > "$fixture/work/shared/entry.mjs"
printf '%s' '${tree.toString('base64')}' | base64 -D > "$fixture/control/darwin-tree.h"
printf '%s' '${broker.toString('base64')}' | base64 -D > "$fixture/control/darwin-broker.h"
printf '%s' '${batch.toString('base64')}' | base64 -D > "$fixture/control/darwin-batch.h"
printf '%s' '${proof.toString('base64')}' | base64 -D > "$fixture/control/darwin-proof.h"
printf '%s' '${deployment.toString('base64')}' | base64 -D > "$fixture/control/darwin-deployment.h"
clang -std=c11 -O2 -Wall -Wextra -Werror "$fixture/control/probe.c" -o "$fixture/out/bin/insrc-managed-temp-removal" -framework CoreFoundation
clang -std=c11 -O2 -Wall -Wextra -Werror "$fixture/control/observer.c" -o "$fixture/out/bin/insrc-darwin-lifecycle"
hdiutil create -type SPARSE -size 2g -fs APFS -volname INSRC_T6_FILLER "$fixture/container.sparseimage" >/dev/null
hdiutil attach -nobrowse -owners on -mountpoint "$fixture/filler" -plist "$fixture/container.sparseimage" > "$fixture/control/attach.plist"
device=$(/usr/bin/python3 -c 'import plistlib,sys; print(plistlib.load(open(sys.argv[1],"rb"))["system-entities"][0]["dev-entry"])' "$fixture/control/attach.plist")
trap 'hdiutil detach "$device" >/dev/null' EXIT
container=$(diskutil info -plist "$fixture/filler" | /usr/bin/python3 -c 'import plistlib,sys; print(plistlib.loads(sys.stdin.buffer.read())["APFSContainerReference"])')
diskutil apfs addVolume "$container" APFSX INSRC_T6_SCOPE -quota 64m -mountpoint "$fixture/scope" >/dev/null
diskutil enableOwnership "$fixture/scope" >/dev/null
chown subho:staff "$fixture/scope"
chmod 700 "$fixture/scope"
dd if=/dev/urandom of="$fixture/scope/baseline" bs=1048576 count=4 2>/dev/null
sample() { sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/scope"; }
sample > "$fixture/control/healthy.json"
chown subho:staff "$fixture/filler"
chmod 700 "$fixture/filler"
sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/filler" insensitive > "$fixture/control/insensitive.log"
sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/control-home" control > "$fixture/control/descriptor-io.log"
dd if=/dev/urandom of="$fixture/scope/quota-pressure" bs=1048576 count=52 2>/dev/null
sync
sample > "$fixture/control/quota.json"
rm "$fixture/scope/quota-pressure"
export INSRC_APFS_FIXTURE="$fixture"
/usr/bin/python3 - <<'PY'
import os
path=os.environ['INSRC_APFS_FIXTURE']+'/filler/sibling-pressure'
block=os.urandom(1024*1024)
with open(path,'wb',buffering=0) as target:
 for _ in range(2600):
  try: target.write(block)
  except OSError as error:
   if error.errno != 28: raise
   break
 os.fsync(target.fileno())
PY
sync
sample > "$fixture/control/container.json"
rm "$fixture/filler/sibling-pressure"
sync
sample > "$fixture/control/recovered.json"
sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/scope" authority "$fixture/control-home" > "$fixture/control/authority.log"
sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/scope" discovery-first "$fixture/control-home/discovery" > "$fixture/control/discovery-first.log"
sudo -u subho '${guestNode}' "$fixture/work/shared/entry.mjs" "$fixture/scope" discovery-second "$fixture/control-home/discovery" > "$fixture/control/discovery-second.log"
echo "FIXTURE=$fixture"
echo "SOURCE=${commit}:${sourceFingerprint}"
sw_vers
uname -m
'${guestNode}' --version
shasum -a 256 "$fixture/out/bin/insrc-managed-temp-removal" "$fixture/out/bin/insrc-darwin-lifecycle"
cat "$fixture/control/descriptor-io.log" "$fixture/control/insensitive.log" "$fixture/control/authority.log"
cat "$fixture/control/discovery-first.log" "$fixture/control/discovery-second.log"
for phase in healthy quota container recovered; do echo "PHASE=$phase"; cat "$fixture/control/$phase.json"; done
`;
  const evidence = await guestScript(script);
  t.diagnostic(evidence);
  const phases = new Map<string, { identity: { volumeUuid: string }; policy: { mode: string }; capacity: { quota: string; used: string; containerFree: string } }>();
  const lines = evidence.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.startsWith('PHASE=')) phases.set(line.slice(6), JSON.parse(lines[index + 1] ?? ''));
  }
  assert.equal(phases.get('healthy')?.policy.mode, 'normal');
  assert.equal(phases.get('quota')?.policy.mode, 'pressure');
  assert.equal(phases.get('container')?.policy.mode, 'pressure');
  assert.equal(phases.get('recovered')?.policy.mode, 'normal');
  const quota = phases.get('quota'), shared = phases.get('container');
  assert.ok(quota && shared);
  assert.ok(BigInt(quota.capacity.containerFree) > BigInt(quota.capacity.quota));
  assert.ok(BigInt(shared.capacity.used) < BigInt(shared.capacity.quota) / 2n);
  assert.equal(quota.identity.volumeUuid, shared.identity.volumeUuid);
  assert.ok(evidence.includes('PASS: descriptor-relative recovery records preserve substituted files and namespace boundaries'));
  assert.ok(evidence.includes('PASS: APFS discovery-second validates bounded cursor progress'));
  assert.ok(evidence.includes('PASS: APFS case-insensitive roots remain observation-only'));
  assert.ok(evidence.includes('PASS: native APFS authority preserves aliases, claims, pins and replacement fences'));
});

test('native APFS mount handoff refuses retained handles and foreign mounts without exposing mutation', {
  skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
  timeout: 180_000,
}, async t => {
  const source = await readFile(new URL('../../native/managed-temp-removal/darwin.c', import.meta.url));
  const control = await readFile(new URL('../../native/managed-temp-removal/darwin-control.h', import.meta.url));
  const discovery = await readFile(new URL('../../native/managed-temp-removal/discovery.h', import.meta.url));
  const darwinDiscovery = await readFile(new URL('../../native/managed-temp-removal/darwin-discovery.h', import.meta.url));
  const tree = await readFile(new URL('../../native/managed-temp-removal/darwin-tree.h', import.meta.url));
  const broker = await readFile(new URL('../../native/managed-temp-removal/darwin-broker.h', import.meta.url));
  const batch = await readFile(new URL('../../native/managed-temp-removal/darwin-batch.h', import.meta.url));
  const proof = await readFile(new URL('../../native/managed-temp-removal/darwin-proof.h', import.meta.url));
  const deployment = await readFile(new URL('../../native/managed-temp-removal/darwin-deployment.h', import.meta.url));
  const evidence = await guestScript(`set -euo pipefail
fixture="$INSRC_APFS_FIXTURE_ROOT"
chmod 755 "$fixture"
mkdir -p "$fixture/control" "$fixture/writer" "$fixture/private/actor" "$fixture/foreign" "$fixture/unexpected"
chmod 700 "$fixture/private"
chown subho:staff "$fixture/unexpected"
printf '%s' '${source.toString('base64')}' | base64 -D > "$fixture/control/probe.c"
printf '%s' '${control.toString('base64')}' | base64 -D > "$fixture/control/darwin-control.h"
printf '%s' '${discovery.toString('base64')}' | base64 -D > "$fixture/control/discovery.h"
printf '%s' '${darwinDiscovery.toString('base64')}' | base64 -D > "$fixture/control/darwin-discovery.h"
printf '%s' '${tree.toString('base64')}' | base64 -D > "$fixture/control/darwin-tree.h"
printf '%s' '${broker.toString('base64')}' | base64 -D > "$fixture/control/darwin-broker.h"
printf '%s' '${batch.toString('base64')}' | base64 -D > "$fixture/control/darwin-batch.h"
printf '%s' '${proof.toString('base64')}' | base64 -D > "$fixture/control/darwin-proof.h"
printf '%s' '${deployment.toString('base64')}' | base64 -D > "$fixture/control/darwin-deployment.h"
clang -std=c11 -O2 -Wall -Wextra -Werror "$fixture/control/probe.c" -o "$fixture/probe" -framework CoreFoundation
hdiutil create -type SPARSE -size 2g -fs APFS -volname INSRC_T6_CONTAINER "$fixture/scope.sparseimage" >/dev/null
hdiutil attach -nobrowse -owners on -mountpoint "$fixture/writer" -plist "$fixture/scope.sparseimage" > "$fixture/control/attach.plist"
device=$(/usr/bin/python3 -c 'import plistlib,sys; print(plistlib.load(open(sys.argv[1],"rb"))["system-entities"][0]["dev-entry"])' "$fixture/control/attach.plist")
foreign_device=''
cleanup() { if [[ -n "$foreign_device" ]]; then hdiutil detach "$foreign_device" >/dev/null; fi; hdiutil detach "$device" >/dev/null; }
trap cleanup EXIT
container=$(diskutil info -plist "$fixture/writer" | /usr/bin/python3 -c 'import plistlib,sys; print(plistlib.loads(sys.stdin.buffer.read())["APFSContainerReference"])')
diskutil unmount "$fixture/writer" >/dev/null
diskutil apfs addVolume "$container" APFSX INSRC_T6_HANDOFF -mountpoint "$fixture/writer" >/dev/null
diskutil enableOwnership "$fixture/writer" >/dev/null
chown subho:staff "$fixture/writer"
chmod 700 "$fixture/writer"
hdiutil create -type SPARSE -size 512m -fs APFS -volname INSRC_T6_FOREIGN "$fixture/foreign.sparseimage" >/dev/null
hdiutil attach -nobrowse -owners on -mountpoint "$fixture/foreign" -plist "$fixture/foreign.sparseimage" > "$fixture/control/foreign-attach.plist"
foreign_device=$(/usr/bin/python3 -c 'import plistlib,sys; print(plistlib.load(open(sys.argv[1],"rb"))["system-entities"][0]["dev-entry"])' "$fixture/control/foreign-attach.plist")
export INSRC_APFS_FIXTURE_ROOT="$fixture"
/usr/bin/python3 - <<'PY'
import os,subprocess,plistlib,json,mmap,ctypes
root=os.environ['INSRC_APFS_FIXTURE_ROOT'];writer=root+'/writer';actor=root+'/private/actor';foreign=root+'/foreign'
def run(args):return subprocess.run(args,capture_output=True,text=True)
def info(path):return plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',path]))
def probe(path):return run(['/usr/bin/sudo','-u','subho',root+'/probe','probe-apfs',path])
original=info(writer);device=original['DeviceNode'];uid=int(subprocess.check_output(['/usr/bin/id','-u','subho']))
open(writer+'/original','w').write('original sentinel');os.chown(writer+'/original',uid,-1)
open(foreign+'/outside','w').write('foreign sentinel')
assert probe(writer).returncode==0
os.seteuid(uid);file=os.open(writer+'/original',os.O_RDWR);directory=os.open(writer,os.O_RDONLY);os.seteuid(0)
assert run(['/sbin/umount',writer]).returncode!=0
os.close(file);assert run(['/sbin/umount',writer]).returncode!=0
assert open(writer+'/original').read()=='original sentinel'
os.close(directory)
os.seteuid(uid);mapped_file=os.open(writer+'/original',os.O_RDWR)
mapping=mmap.mmap(mapped_file,0,access=mmap.ACCESS_WRITE);os.close(mapped_file);os.seteuid(0)
assert run(['/sbin/umount',writer]).returncode!=0
address=ctypes.addressof(ctypes.c_char.from_buffer(mapping))
protect=ctypes.CDLL(None,use_errno=True).mprotect
protect.argtypes=[ctypes.c_void_p,ctypes.c_size_t,ctypes.c_int]
assert protect(address,len(mapping),1)==0
assert run(['/sbin/umount',writer]).returncode!=0
assert protect(address,len(mapping),3)==0
mapping[0:1]=b'o';mapping.flush();mapping.close()
assert run(['/sbin/umount',writer]).returncode==0
assert run(['/sbin/mount_apfs','-o','owners,nobrowse,nodev,nosuid',device,actor]).returncode==0
assert info(actor)['VolumeUUID']==original['VolumeUUID']
held=os.open(actor,os.O_RDONLY)
assert run(['/usr/bin/sudo','-u','subho','/bin/cat',actor+'/original']).returncode!=0
assert run(['/usr/bin/sudo','-u','subho','/sbin/mount_apfs',device,root+'/unexpected']).returncode!=0
assert run(['/sbin/mount_apfs',device,root+'/unexpected']).returncode!=0
assert run(['/usr/bin/sudo','-u','subho','/usr/sbin/diskutil','unmount','force',device]).returncode!=0
assert run([root+'/probe','remove-apfs',actor]).returncode==7
assert open(actor+'/original').read()=='original sentinel'
os.close(held)
assert run(['/sbin/umount',actor]).returncode==0
assert run(['/sbin/mount_apfs','-o','owners,nobrowse,nodev,nosuid',device,writer]).returncode==0
assert info(writer)['VolumeUUID']==original['VolumeUUID']
foreign_volume=info(foreign)['DeviceNode']
assert run(['/sbin/umount',foreign]).returncode==0
os.mkdir(writer+'/nested')
assert run(['/sbin/mount_apfs','-o','owners,nobrowse',foreign_volume,writer+'/nested']).returncode==0
assert probe(writer).returncode!=0
assert open(writer+'/nested/outside').read()=='foreign sentinel'
assert open(writer+'/original').read()=='original sentinel'
assert run(['/sbin/umount',writer+'/nested']).returncode==0
assert probe(writer).returncode==0
print('PASS: retained writable, directory and mmap handles force a safe busy refusal')
print('PASS: private handoff preserves the volume and denies competing writer access and exposure')
print('PASS: nested foreign mounts are refused and both payloads remain exact')
print('PASS: Darwin mutation remains disabled')
PY
echo "FIXTURE=$fixture"
sw_vers
shasum -a 256 "$fixture/probe"
`);
  t.diagnostic(evidence);
  assert.ok(evidence.includes('PASS: Darwin mutation remains disabled'));
});

async function brokerFixture(t: TestContext, pause: number, proofFault = false, retirementFaults = false, production = false): Promise<void> {
  const base = new URL('../../native/managed-temp-removal/', import.meta.url);
  const sources: Array<{ name: string; contents: Buffer }> = [];
  for (const name of ['darwin.c', 'darwin-control.h', 'discovery.h', 'darwin-discovery.h', 'darwin-tree.h', 'darwin-broker.h', 'darwin-batch.h', 'darwin-proof.h', 'darwin-deployment.h']) {
    sources.push({ name, contents: await readFile(new URL(name, base)) });
  }
  const exercise = await readFile(new URL('./fixtures/managed-temp-apfs-broker.py', import.meta.url));
  const observer = await readFile(new URL('../../native/darwin-lifecycle/identity.c', import.meta.url));
  const bundled = await build({ entryPoints: [fileURLToPath(new URL('./fixtures/managed-temp-apfs-admission.ts', import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', target: 'node22', write: false });
  const driver = bundled.outputFiles[0];
  assert.ok(driver);
  const sourceFingerprint = createHash('sha256');
  for (const source of sources) sourceFingerprint.update(source.name).update(source.contents);
  sourceFingerprint.update(exercise).update(observer).update(driver.contents);
  const evidence = await guestScript(`set -euo pipefail
fixture="$INSRC_APFS_FIXTURE_ROOT"
chmod 755 "$fixture"
mkdir -p "$fixture/control" "$fixture/filler" "$fixture/staging" "$fixture/out/bin" "$fixture/work/shared"
${sources.map(source => `printf '%s' '${source.contents.toString('base64')}' | base64 -D > "$fixture/control/${source.name}"`).join('\n')}
printf '%s' '${exercise.toString('base64')}' | base64 -D > "$fixture/control/exercise.py"
printf '%s' '${observer.toString('base64')}' | base64 -D > "$fixture/control/observer.c"
printf '%s' '${Buffer.from(driver.contents).toString('base64')}' | base64 -D > "$fixture/work/shared/entry.mjs"
clang -std=c11 -O2 -Wall -Wextra -Werror -DINSRC_MANAGED_TEMP_APFS_FIXTURE=${production ? 0 : 1} "$fixture/control/darwin.c" -o "$fixture/probe" -framework CoreFoundation
clang -std=c11 -O2 -Wall -Wextra -Werror "$fixture/control/darwin.c" -o "$fixture/release-probe" -framework CoreFoundation
clang -std=c11 -O2 -Wall -Wextra -Werror "$fixture/control/observer.c" -o "$fixture/out/bin/insrc-darwin-lifecycle"
cp "$fixture/probe" "$fixture/out/bin/insrc-managed-temp-removal"
image="$fixture/container.sparseimage"
${production ? `mkdir -p /private/var/db/insrc-managed-temp-apfs
chmod 700 /private/var/db/insrc-managed-temp-apfs
key=$(/usr/bin/python3 -c 'import hashlib,sys; print(hashlib.sha256((sys.argv[1]+"/project").encode()).hexdigest())' "$fixture")
image="/private/var/db/insrc-managed-temp-apfs/$(id -u subho)-$key.sparseimage"` : ''}
umask 077
hdiutil create -type SPARSE -size 2g -fs APFS -volname INSRC_T6_BROKER_CONTAINER "$image" >/dev/null
hdiutil attach -nobrowse -owners on -mountpoint "$fixture/filler" -plist "$image" > "$fixture/control/attach.plist"
device=$(/usr/bin/python3 -c 'import plistlib,sys; print(plistlib.load(open(sys.argv[1],"rb"))["system-entities"][0]["dev-entry"])' "$fixture/control/attach.plist")
trap 'hdiutil detach "$device" >/dev/null' EXIT
export INSRC_APFS_GUEST_NODE='${guestNode}'
export INSRC_APFS_DEPLOYMENT='${production ? 1 : 0}'
export INSRC_APFS_IMAGE="$image"
export INSRC_APFS_ACTOR_PAUSE='${pause}'
export INSRC_APFS_PROOF_FAULT='${proofFault ? 1 : 0}'
export INSRC_APFS_RETIREMENT_FAULTS='${retirementFaults ? 1 : 0}'
cleanup_broker_fixture() {
  hdiutil detach "$device" >/dev/null || return
  if [ "$image" != "$fixture/container.sparseimage" ]; then
    mkdir -m 700 "$fixture/protected"
    mv "$image" "$fixture/protected/container.sparseimage"
  fi
  /usr/bin/python3 - "$fixture/control/writer-guard.json" <<'PY_GUARD'
import json,os,stat,sys
if os.path.exists(sys.argv[1]):
 record=json.load(open(sys.argv[1]));current=os.lstat(record['path'])
 if (current.st_dev,current.st_ino)!=(record['device'],record['inode']):
  raise RuntimeError('fixture guard identity changed; preserve it for inspection')
 if current.st_uid==0 and current.st_flags&stat.SF_IMMUTABLE:
  os.chflags(record['path'],record['flags']);os.chmod(record['path'],record['mode']);os.chown(record['path'],record['uid'],record['gid'])
PY_GUARD
}
trap cleanup_broker_fixture EXIT
/usr/bin/python3 "$fixture/control/exercise.py"
echo "FIXTURE=$fixture"
echo "SOURCE=${sourceFingerprint.digest('hex')}"
sw_vers
shasum -a 256 "$fixture/probe" "$fixture/release-probe"
`, production ? 180 : 120);
  t.diagnostic(evidence);
  assert.ok(evidence.includes(production
    ? 'PASS: qualified release helper and default remover preserve authority across broker restart, settlement and retirement'
    : 'PASS: APFS broker refuses retained writers, persists seals, recovers privately and preserves payload'));
}

for (const pause of [1, 2, 3, 4, 5, 6, 7]) {
  test(`native APFS broker and actor interruption phase ${pause} preserves authority`, {
    skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
    timeout: 180_000,
  }, async t => brokerFixture(t, pause));
}

for (const pause of [1, 2, 3, 4, 5, 6, 7]) {
  test(`native APFS complete-proof interruption phase ${pause} preserves authority`, {
    skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
    timeout: 180_000,
  }, async t => brokerFixture(t, pause, true));
}

test('native APFS settlement and retirement interruption preserves evidence', {
  skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
  timeout: 180_000,
}, async t => brokerFixture(t, 5, false, true));


test('qualified APFS release deployment uses the default remover and rejects missing or changed provisioning', {
  skip: socket === undefined ? 'requires an explicitly selected native macOS guest agent' : false,
  timeout: 240_000,
}, async t => brokerFixture(t, 0, false, true, true));
