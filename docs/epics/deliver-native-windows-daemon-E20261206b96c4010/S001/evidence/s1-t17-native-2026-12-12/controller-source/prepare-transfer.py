import pathlib,tarfile,hashlib,json,base64
p=pathlib.Path('.insrc/tmp/t17-wsl');config=json.loads((p/'fixture-config.json').read_text());prepared=json.loads((p/'prepared-public.json').read_text())
with tarfile.open(p/'harness.tar.gz','w:gz') as t:t.add(p/'harness',arcname='harness')
sha=hashlib.sha256((p/'harness.tar.gz').read_bytes()).hexdigest()
root=json.loads(pathlib.Path('.insrc/tmp/t16-wsl/host-config.json').read_text())['assetRoot']
server=json.loads(pathlib.Path('/home/subho/work/dev/insors/insrc/.insrc/tmp/t9-wsl/package-session.json').read_text())['url']
code='''import os,pathlib,tarfile,hashlib,json,subprocess
assert os.getuid()==os.geteuid()==1000
source=pathlib.Path(ARCHIVE)
assert hashlib.sha256(source.read_bytes()).hexdigest()==EXPECTED
work=pathlib.Path(WORK);work.mkdir(mode=0o700)
with tarfile.open(source) as archive:
 for item in archive.getmembers():
  parts=pathlib.PurePosixPath(item.name).parts
  assert parts and parts[0]=='harness' and not item.name.startswith('/') and '..' not in parts and (item.isfile() or item.isdir())
 archive.extractall(work,filter='data')
entry=work/'harness/scripts/entry.mjs';assert hashlib.sha256(entry.read_bytes()).hexdigest()==ENTRY
assert hashlib.sha256((work/'harness/harness-manifest.v1.json').read_bytes()).hexdigest()==MANIFEST
p=subprocess.run([NODE,str(entry)],input=b'{"operation":"observe"}',stdout=subprocess.PIPE,stderr=subprocess.PIPE,env={'HOME':'/home/subhoghosh','PATH':'/usr/bin:/bin','WSL_INTEROP':os.environ.get('WSL_INTEROP','')},timeout=110)
print(json.dumps({'exitCode':p.returncode,'stdout':p.stdout.decode(),'stderr':p.stderr.decode()}))
'''
linuxroot='/mnt/'+root[0].lower()+root[2:].replace('\\','/')
for k,v in {'ARCHIVE':linuxroot+'/t17-native-harness.tar.gz','EXPECTED':sha,'WORK':config['work'],'ENTRY':prepared['entrySha256'],'MANIFEST':prepared['manifestSha256'],'NODE':config['bootstrapRuntimeRoot']+'/bin/node'}.items():code=code.replace(k,repr(v))
command="import base64;exec(base64.b64decode('"+base64.b64encode(code.encode()).decode()+"'))"
prefix=pathlib.Path('.insrc/tmp/t16-wsl/verify-runtime.ps1').read_text().split('$root=')[0]
q=lambda s:"'"+s.replace("'","''")+"'"
args='--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+command+'"'
ps=prefix+'$root='+q(root)+'\n$w=New-Object Net.WebClient;$w.Proxy=$null;$w.DownloadFile('+q(server+'/assets/t17-native-harness.tar.gz')+",(Join-Path $root 't17-native-harness.tar.gz'));$w.Dispose()\n"+"if((Hash (Join-Path $root 't17-native-harness.tar.gz')) -cne "+q(sha)+"){throw 'native fixture transfer digest'}\n$wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'\n$observe=Run $wsl "+q(args)+" @() 120000 'Restricted'\n$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-native-harness-observe';observe=$observe;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n"
(p/'observe.ps1').write_text(ps)
print('Prepared SHA-pinned native fixture',sha)
