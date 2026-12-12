from pathlib import Path
import base64,hashlib,json,sys
p=Path('.insrc/tmp/t17-wsl');config=json.loads((p/'fixture-config.json').read_text());prepared=json.loads((p/'prepared-public.json').read_text());request=(p/'request.json').read_bytes();trust=(p/'current-trust.json').read_bytes();phase=json.loads(request)['operation']
record=json.loads((p/'candidate-inventory.json').read_text())
linux=r'''import os,pathlib,json,hashlib,runpy,signal,subprocess,selectors,time,uuid
config=CONFIG
assert os.getuid()==os.geteuid()==1000
work=pathlib.Path(config['work']);entry=work/'harness/scripts/entry.mjs'
assert hashlib.sha256(entry.read_bytes()).hexdigest()==config['entrySha256']
assert hashlib.sha256((work/'harness/harness-manifest.v1.json').read_bytes()).hexdigest()==config['manifestSha256']
assert hashlib.sha256(pathlib.Path(config['node']).read_bytes()).hexdigest()==config['nodeSha256']
owner=pathlib.Path(config['owner']);assert hashlib.sha256(owner.read_bytes()).hexdigest()=='c57e7e2bf3baf45e004e1ed80ed95303c0b47698b7e541688da8e7d026942890'
functions=runpy.run_path(str(owner),run_name='fixture')
request=work/('request-'+str(uuid.uuid4())+'.json')
with request.open('xb') as f:os.chmod(request,0o600);f.write(__import__('base64').b64decode(config['request']))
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
    chunks[key.data].extend(b);assert len(chunks[key.data])<=4096,'native suite output bound'
 code=p.wait(timeout=max(.01,deadline-time.monotonic()))
 sys.stdout.buffer.write(chunks[0]);sys.stderr.buffer.write(chunks[1]);sys.exit(code)
finally:
 if p.poll() is None:p.kill()
 p.wait(timeout=3);p.stdout.close();p.stderr.close();selector.close()
"""
env={'HOME':'/home/subhoghosh','PATH':'/usr/bin:/bin','LANG':'C.UTF-8','WSL_INTEROP':os.environ.get('WSL_INTEROP','')}
def expire(_s,_f):raise RuntimeError('native suite outer deadline')
signal.signal(signal.SIGALRM,expire);signal.signal(signal.SIGTERM,expire);signal.signal(signal.SIGHUP,expire);signal.alarm(350)
settings={'request':str(request),'node':config['node'],'entry':str(entry)}
output,adopted=functions['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',wrapper,json.dumps(settings)],env)
print(json.dumps({'result':json.loads(output),'actorsClosed':True,'kernelNoChildren':True,'adoptedClosed':adopted}))
'''
settings={'work':config['work'],'entrySha256':prepared['entrySha256'],'manifestSha256':prepared['manifestSha256'],'node':config['bootstrapRuntimeRoot']+'/bin/node','nodeSha256':'243fd8938011479f41b3de101842150fa990f33fbbb3f7aabd330857f2d79e1d','owner':record['checkout']+'/scripts/__tests__/fixtures/wsl-native-candidate-driver.py','request':base64.b64encode(request).decode()}
linux=linux.replace('CONFIG',repr(settings));(p/(phase+'-owned-driver.py')).write_text(linux)
command="import base64;_b=base64.b64decode('"+base64.b64encode(linux.encode()).decode()+"');import hashlib;assert hashlib.sha256(_b).hexdigest()=='"+hashlib.sha256(linux.encode()).hexdigest()+"';exec(compile(_b,'<native-suite-owner>','exec'))"
args='--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+command+'"'
q=lambda s:"'"+s.replace("'","''")+"'"
windowsRoot=json.loads(Path('.insrc/tmp/t16-wsl/host-config.json').read_text())['assetRoot']
ps=Path('.insrc/tmp/t16-wsl/verify-runtime.ps1').read_text().split('$root=')[0]+"$root="+q(windowsRoot)+"\n[IO.File]::WriteAllBytes((Join-Path $root 'wsl-authority-trust.v1.json'),[Convert]::FromBase64String('"+base64.b64encode(trust).decode()+"'))\n$wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'\n$execution=Run $wsl "+q(args)+" @() 370000 'Restricted'\n$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-owned-"+phase+"';execution=$execution;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n"
(p/(phase+'.ps1')).write_text(ps)
print('Prepared owned',phase,'with SHA-pinned current entry and original kernel owner')
