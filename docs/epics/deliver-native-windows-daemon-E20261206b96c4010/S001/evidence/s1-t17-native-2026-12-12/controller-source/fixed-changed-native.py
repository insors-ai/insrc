import os,pathlib,json,hashlib,runpy,signal,subprocess,selectors,time,uuid
import sys,base64
config={'work': '/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/4d6da8d9-bceb-48aa-acad-ff023d5e2ee5/fixture/t17-d58848e5-0704-4dfe-b218-d15976feb57a', 'entrySha256': '1f26d069f873960a671b663a2cafaa095cd89edc0388e65cbbeeca49dbb65317', 'manifestSha256': '2a18b033a4cb1e7b4d4961d986612588b04692ea57bef15a4d66a22f9b3ce4b1', 'node': '/home/subhoghosh/.insrc-wsl-bootstrap-v1/runtime-state/runtimes/node-v22.22.1-linux-x64/07c8aafa60644fb81adefa1ee7da860eb1920851ffdc9a37020ab0be47fbc10e/distribution/bin/node', 'nodeSha256': '243fd8938011479f41b3de101842150fa990f33fbbb3f7aabd330857f2d79e1d', 'owner': '/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/4d6da8d9-bceb-48aa-acad-ff023d5e2ee5/fixture/native-941fd4bc-f3eb-417e-b231-9fce7c27664a/candidate/scripts/__tests__/fixtures/wsl-native-candidate-driver.py', 'request': ''}
_request=sys.stdin.buffer.read(65537);assert 0<len(_request)<=65536;config['request']=base64.b64encode(_request).decode();_operation=json.loads(_request)['operation'];assert _operation in ['observe','enroll','run']
assert os.getuid()==os.geteuid()==1000
work=pathlib.Path(config['work']);entry=work/'harness/scripts/entry.mjs'
assert hashlib.sha256(entry.read_bytes()).hexdigest()==config['entrySha256']
assert hashlib.sha256((work/'harness/harness-manifest.v1.json').read_bytes()).hexdigest()==config['manifestSha256']
assert hashlib.sha256(pathlib.Path(config['node']).read_bytes()).hexdigest()==config['nodeSha256']
owner=pathlib.Path(config['owner']);assert hashlib.sha256(owner.read_bytes()).hexdigest()=='c57e7e2bf3baf45e004e1ed80ed95303c0b47698b7e541688da8e7d026942890'
functions=runpy.run_path(str(owner),run_name='fixture')
request=work/('request-'+str(uuid.uuid4())+'.json')
with request.open('xb') as f:os.chmod(request,0o600);f.write(__import__('base64').b64decode(config['request']))
assert _operation=='run'
_target=pathlib.Path('/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/4d6da8d9-bceb-48aa-acad-ff023d5e2ee5/fixture/native-941fd4bc-f3eb-417e-b231-9fce7c27664a/candidate/node_modules/fs-ext/build/Release/fs_ext.node');_expected='a490bb25fc016030b3279ab4ddb197d225860ea9f9305893bd7a78c0ae030583';_before=_target.stat();_bytes=_target.read_bytes();assert hashlib.sha256(_bytes).hexdigest()==_expected
_backup=pathlib.Path(config['work'])/('negative-original-'+str(uuid.uuid4()))
_fixtureBefore=sorted(str(x) for x in pathlib.Path('/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/4d6da8d9-bceb-48aa-acad-ff023d5e2ee5/fixture/t17-d58848e5-0704-4dfe-b218-d15976feb57a/state').glob('anchors/*/native-fixtures/*'))
with _backup.open('xb') as f:os.chmod(_backup,0o600);f.write(_bytes);f.flush();os.fsync(f.fileno())
with _target.open('r+b') as f:f.seek(-1,2);f.write(bytes([_bytes[-1]^1]));f.flush();os.fsync(f.fileno())

wrapper=r"""import subprocess,json,sys,selectors,os,time,ctypes,signal
settings=json.loads(sys.argv[1]);parent=os.getpid();libc=ctypes.CDLL('libc.so.6')
def setup():
 if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
with open(settings['request'],'rb') as input:
 p=subprocess.Popen([settings['node'],settings['entry']],stdin=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE,preexec_fn=setup)
selector=selectors.DefaultSelector();chunks=[bytearray(),bytearray()];deadline=time.monotonic()+330
try:
 for i,stream in enumerate((p.stdout,p.stderr)):
  os.set_blocking(stream.fileno(),False);selector.register(stream,selectors.EVENT_READ,i)
 while selector.get_map():
  assert time.monotonic()<deadline,'native suite child deadline'
  for key,_ in selector.select(.1):
   b=os.read(key.fd,1024)
   if not b:selector.unregister(key.fileobj)
   else:
    chunks[key.data].extend(b);assert len(chunks[key.data])<=131072,'native suite output bound'
 code=p.wait(timeout=max(.01,deadline-time.monotonic()))
 if settings['operation']=='observe' and code==0:
  import pathlib,hashlib,uuid
  target=pathlib.Path(settings['work'])/('observed-'+str(uuid.uuid4())+'.json');target.write_bytes(chunks[0]);target.chmod(0o600)
  print(json.dumps({'output':str(target),'sha256':hashlib.sha256(chunks[0]).hexdigest()}))
 else:
  reason=chunks[1].decode(errors='replace')
  assert code==1 and 'WSL admission refused: artifact' in reason and 'native inventory changed fields:' in reason,'unexpected negative-case exit: '+str(code)+' '+reason[-1500:]
  print(json.dumps({'expectedRefusal':True,'exitCode':code,'reason':reason[-2400:],'inventoryDriftDiagnostic':next(x for x in reason.splitlines() if x.startswith('native inventory changed fields:'))}));code=0
 sys.exit(code)
finally:
 if p.poll() is None:p.kill()
 p.wait(timeout=3);p.stdout.close();p.stderr.close();selector.close()
"""
env={'HOME':'/home/subhoghosh','PATH':'/usr/bin:/bin','LANG':'C.UTF-8','WSL_INTEROP':os.environ.get('WSL_INTEROP','')}
def expire(_s,_f):raise RuntimeError('native suite outer deadline')
signal.signal(signal.SIGALRM,expire);signal.signal(signal.SIGTERM,expire);signal.signal(signal.SIGHUP,expire);signal.alarm(350)
settings={'request':str(request),'node':config['node'],'entry':str(entry),'operation':_operation,'work':config['work']}
try:
 output,adopted=functions['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',wrapper,json.dumps(settings)],env)
finally:
 with _target.open('r+b') as f:f.write(_bytes);f.truncate();f.flush();os.fsync(f.fileno())
 os.utime(_target,ns=(_before.st_atime_ns,_before.st_mtime_ns))
 assert hashlib.sha256(_target.read_bytes()).hexdigest()==_expected
 _fixtureAfter=sorted(str(x) for x in pathlib.Path('/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/4d6da8d9-bceb-48aa-acad-ff023d5e2ee5/fixture/t17-d58848e5-0704-4dfe-b218-d15976feb57a/state').glob('anchors/*/native-fixtures/*'));assert _fixtureBefore==_fixtureAfter,'negative case created native fixtures'
result=json.loads(output);result.update({'negativeCase':'changed-native','candidateRestored':True,'noNewNativeFixtures':True,'nativeFile':'node_modules/fs-ext/build/Release/fs_ext.node'})
if _operation=='observe':
 path=pathlib.Path(result['output']);blob=path.read_bytes();assert len(blob)<=131072 and hashlib.sha256(blob).hexdigest()==result['sha256'];result=json.loads(blob)
print(json.dumps({'result':result,'actorsClosed':True,'kernelNoChildren':True,'adoptedClosed':adopted}))
