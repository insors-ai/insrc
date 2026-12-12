from pathlib import Path
import json,hashlib,base64
p=Path('.insrc/tmp/t17-wsl');record=json.loads((p/'candidate-inventory.json').read_text());roots={'controller':record['work']+'/.insrc/tmp/test-harness/runs/'+record['controllerRunId'],'build':record['checkout']+'/.insrc/tmp/test-harness/runs/'+record['buildRunId']};q=lambda s:"'"+s.replace("'","''")+"'"
code=r'''import pathlib,json,os,hashlib,gzip,base64,stat
roots=ROOTS;files=[];total=0
for kind,name in roots.items():
 root=pathlib.Path(name);assert root.resolve()==root
 for path in sorted(root.iterdir()):
  if path.is_dir():continue
  fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
  try:
   before=os.fstat(fd);assert stat.S_ISREG(before.st_mode) and before.st_uid==os.getuid()==1000 and before.st_size<=2097152
   blob=b''
   while len(blob)<=2097152:
    chunk=os.read(fd,65536)
    if not chunk:break
    blob+=chunk
   after=os.fstat(fd);named=path.lstat();assert (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns)==(named.st_dev,named.st_ino,named.st_size,named.st_mtime_ns)
  finally:os.close(fd)
  total+=len(blob);assert total<=8388608;files.append({'kind':kind,'name':path.name,'sha256':hashlib.sha256(blob).hexdigest(),'size':len(blob),'base64':base64.b64encode(blob).decode()})
wire=json.dumps({'files':files},separators=(',',':')).encode();compressed=base64.b64encode(gzip.compress(wire,mtime=0)).decode();assert len(compressed)<900000
print(json.dumps({'sha256':hashlib.sha256(wire).hexdigest(),'gzipBase64':compressed}))
'''.replace('ROOTS',repr(roots))
command="import base64,hashlib;_b=base64.b64decode('"+base64.b64encode(code.encode()).decode()+"');assert hashlib.sha256(_b).hexdigest()=='"+hashlib.sha256(code.encode()).hexdigest()+"';exec(compile(_b,'<readonly-build-evidence-export>','exec'))";args='--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+command+'"'
ps=Path('.insrc/tmp/t16-wsl/verify-runtime.ps1').read_text().split('$root=')[0]+"$wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'\n$export=Run $wsl "+q(args)+" @() 30000 'Restricted'\n$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-exact-build-logs-export';export=$export;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n";(p/'build-logs-export.ps1').write_text(ps);print('Prepared exact closed-controller/build log export')
