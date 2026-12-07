/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { detectWslPresence, decodeWslLinuxObservation } from '../wsl-environment.js';
import vectors from '../../assets/wsl/wsl-authority-v1.vectors.json' with { type: 'json' };

const selection = vectors.context.installer.selection;
import { linuxProfile as profile, linuxRoots as roots, linuxObservation as observation } from './fixtures/wsl-linux-observation.js';

test('WSL detection cannot be bypassed by removing or forging environment hints', () => {
 const native = { platform:'linux',kernelRelease:'7.0.0-generic',procRelease:'7.0.0-generic',procVersion:'Linux version 7.0.0-generic' };
 for (const field of ['kernelRelease','procRelease','procVersion'] as const) {
  for (const marker of ['6.6.87.2-microsoft-standard-WSL2','Linux version 4.4.0-Microsoft','WSL custom kernel']) {
   for (const distroHint of [undefined,'Ubuntu','forged-native']) for (const interopHint of [undefined,'/forged/socket']) {
    assert.equal(detectWslPresence({...native,[field]:marker,distroHint,interopHint}),'wsl');
   }
  }
 }
 assert.equal(detectWslPresence(native),'native-linux');
 assert.equal(detectWslPresence({...native,distroHint:'Ubuntu'}),'suspected');
 assert.equal(detectWslPresence({...native,interopHint:'/forged/socket'}),'suspected');
 for (const field of ['kernelRelease','procRelease','procVersion'] as const) assert.equal(detectWslPresence({...native,[field]:undefined}),'unavailable');
 assert.equal(detectWslPresence({...native,platform:'darwin',distroHint:'Ubuntu'}),'other-platform');
 assert.equal(detectWslPresence({...native,platform:'win32'}),'other-platform');
});

test('Linux observation requires exact selected context admitted profile closed capabilities and ext4 roots', () => {
 assert.throws(() => decodeWslLinuxObservation(JSON.stringify(observation()),selection,{} as typeof profile,roots));
 const checked = decodeWslLinuxObservation(JSON.stringify(observation()),selection,profile,roots);
 assert.ok(Object.isFrozen(checked));assert.ok(Object.isFrozen(checked.roots));
 for (const patch of [ {uid:0},{gid:0},{uid:1001},{user:'root'},{home:'/forged'},{windowsOwnerSid:'wrong'}, {distributionName:'other'},
  {registrationIdentity:'other'}, {hostBuild:'unknown'},{kernelRelease:'6.6.87.2-custom'},{kernelVersion:'custom build'},{wslVersion:'unknown'},
  {linuxArch:'arm64'}, {fixtureClosed:false},{admitted:true}, {capabilities:{...checked.capabilities,noFollow:false}} ]) {
  assert.throws(() => decodeWslLinuxObservation(JSON.stringify({...observation(),...patch}),selection,profile,roots));
 }
 for (const patch of [ {filesystemType:'9p'},{filesystemType:'drvfs'},{filesystemType:'cifs'},{filesystemType:'ntfs'},
  {path:'/mnt/c/state'},{path:roots.state+'/../state'},{options:['ro']},{mountRoot:'/alias'},{mountTarget:'/bind'}, {inode:'500\n'}, {filesystemUuid:'not-a-uuid'} ]) {
  const v=observation(); assert.throws(() => decodeWslLinuxObservation(JSON.stringify({...v,roots:v.roots.map((r,i)=>i===0?{...r,...patch}:r)}),selection,profile,roots));
 }
 const v=observation();assert.throws(()=>decodeWslLinuxObservation(JSON.stringify({...v,roots:[v.roots[0],...v.roots.slice(0,4)]}),selection,profile,roots));
 assert.throws(()=>decodeWslLinuxObservation('{"version":1,"version":1}',selection,profile,roots));
 assert.throws(()=>decodeWslLinuxObservation('{"version":1,"phase":"unavailable","reason":"interop-context"}',selection,profile,roots));
 assert.throws(()=>decodeWslLinuxObservation(' '.repeat(32769),selection,profile,roots));
 assert.throws(()=>decodeWslLinuxObservation(Buffer.from([0xff]),selection,profile,roots));
});

// Runs actual isolated Unix socket/flock/rename/fsync/no-follow primitives, plus
// pre-effect negative cases in the same exact authenticated-script implementation.
// Synthetic kernel/mount/identity inputs are NOT Windows qualification evidence.
test('Linux preflight rejects foreign nested mounts missing interop and unsafe user context before effects', { skip: process.platform !== 'linux' }, () => {
 const unprepared = spawnSync('/bin/sh', ['scripts/wsl-environment-probe.sh','observe-v1'], { encoding: 'utf8', timeout: 10000, maxBuffer: 65536, env: { PATH: '/usr/bin:/bin', WSL_DISTRO_NAME: 'forged', WSL_INTEROP: '/forged/socket' } });
 assert.equal(unprepared.status, 2); assert.equal(JSON.parse(unprepared.stdout).reason, 'probe-unqualified');
 const shell = readFileSync('scripts/wsl-environment-probe.sh','utf8');
 const code = shell.split("<<'INSRC_WSL_PYTHON'\n")[1]!.split('\nINSRC_WSL_PYTHON')[0]!;
 const driver = `import sys,json,tempfile,os,base64,platform\nns={'__name__':'fixture_module'}\nexec(compile(sys.stdin.read(),'authenticated-probe-fixture','exec'),ns)\n` + String.raw`
require=ns['require']; Refusal=ns['Refusal']
def refused(fn, reason):
 try: fn()
 except Refusal as e: assert e.reason==reason,(e.reason,reason)
 else: raise AssertionError('expected refusal: '+reason)
# Kernel markers still win without any environment hints; forged hints do not admit.
assert ns['presence']('6.6-microsoft-standard-WSL2','generic','generic')=='wsl'
assert ns['presence']('generic','generic','generic','Ubuntu','forged')=='suspected'
# Real mountinfo grammar, escaped space and longest enclosing mount.
line='42 1 8:16 / / rw,relatime - ext4 /dev/sdb rw\n'
rows=ns['mounts'](line)
assert ns['root_mount'](rows,'/home/u/state','/home/u')['id']=='42'
for fs in ('9p','drvfs','cifs','ntfs','fuseblk'):
 foreign=ns['mounts']('42 1 8:16 / / rw - '+fs+' host rw\n')
 refused(lambda:ns['root_mount'](foreign,'/home/u/state','/home/u'),'foreign-filesystem')
nested=ns['mounts'](line+'43 42 0:1 / /home/u/state/nested rw - 9p C:\\134host rw\n')
refused(lambda:ns['root_mount'](nested,'/home/u/state','/home/u'),'nested-mount')
# A mount ancestor with escaped whitespace is decoded rather than split as a path.
escaped=ns['mounts'](line+'43 42 0:1 / /home/u/a\\040b rw - 9p host rw\n')
refused(lambda:ns['root_mount'](escaped,'/home/u/a b/state','/home/u/a b'),'foreign-filesystem')
# The real no-follow walk rejects an ancestor link; it never follows it into payload.
with tempfile.TemporaryDirectory(prefix='insrc-wsl-preflight-test-') as path:
 os.symlink('/etc',path+'/alias')
 r=ns['Roots']()
 try:
  try:r.directory(path+'/alias/child',os.getuid())
  except (OSError,Refusal):pass
  else:raise AssertionError('followed ancestor symlink')
 finally:r.close()
# Interop absence refuses before image launch/capability fixture creation.
oldread=ns['read'];ns['read']=lambda *args:'disabled'
refused(lambda:ns['interop']({}, {}, {}, os.getuid(),None,'/fixed-context.exe'),'interop-unavailable')
ns['read']=oldread
# Actual Unix filesystem primitives and confirmation that only our fresh fixture closed.
with tempfile.TemporaryDirectory(prefix='insrc-wsl-capability-test-') as path:
 fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY)
 try:
  result=ns['capabilities'](fd,path)
  assert len(result)==8 and all(result.values())
  assert os.listdir(fd)==[]
 finally:os.close(fd)
# Cleanup never reports success or deletes a replacement with different identity.
# Both files are synthetic and remain inside this test's private directory.
with tempfile.TemporaryDirectory(prefix='insrc-wsl-capability-fault-') as path:
 fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY);real_fsync=os.fsync;flipped=[False]
 def replace_during_fsync(target):
  if not flipped[0] and ns['stat'].S_ISDIR(os.fstat(target).st_mode):
   flipped[0]=True;os.rename('b','owned-original',src_dir_fd=target,dst_dir_fd=target)
   other=os.open('b',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600,dir_fd=target)
   os.write(other,b'replacement must survive');os.close(other)
  real_fsync(target)
 ns['os'].fsync=replace_during_fsync
 try:refused(lambda:ns['capabilities'](fd,path),'fixture-changed')
 finally:ns['os'].fsync=real_fsync;os.close(fd)
 entries=os.listdir(path);assert len(entries)==1
 with open(path+'/'+entries[0]+'/b','rb') as f:assert f.read()==b'replacement must survive'
# Unsafe live user is checked before mounts, interop, tools or fixture writes.
frame={'version':1,'phase':'before','observation':{}}
request={'version':1,'user':'root','home':'/root','roots':dict.fromkeys(ns['ROLES'],'/root/x')}
enc=lambda v:base64.b64encode(json.dumps(v).encode()).decode()
olduname=ns['platform'].uname; oldread=ns['read']
ns['platform'].uname=lambda: type('U',(),dict(release='6.6.87.2-microsoft-standard-WSL2',version='fixture',machine='x86_64'))()
ns['read']=lambda path,*rest:'6.6.87.2-microsoft-standard-WSL2'
refused(lambda:ns['observe'](['observe-v1',str(os.getuid() or 1000),enc(frame),enc(request),'/mnt/c/helper.exe'],{}),'linux-user')
ns['platform'].uname=olduname;ns['read']=oldread
print(json.dumps(dict(fixtureClosed=True,capabilities=result,negativeCases=13)))
`;
 const result=JSON.parse(execFileSync('/usr/bin/python3',['-I','-S','-B','-c',driver],{input:code,encoding:'utf8',timeout:15000,maxBuffer:65536}));
 assert.equal(result.fixtureClosed,true);assert.equal(result.negativeCases,13);
});
