from pathlib import Path
import json,base64,hashlib,sys
p=Path('.insrc/tmp/t17-wsl');receipt=json.loads((p/sys.argv[1]).read_text());kind=sys.argv[2]
if 'receipt' in receipt:receipt=receipt['receipt']
assert kind in ['inventory','native-result']
linux=r'''import os,pathlib,json,gzip,base64,hashlib,stat
path=pathlib.Path(FILE);fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
try:
 before=os.fstat(fd);assert stat.S_ISREG(before.st_mode) and before.st_uid==os.getuid() and 0<before.st_size<=16777216
 blob=b''
 while len(blob)<=16777216:
  chunk=os.read(fd,65536)
  if not chunk:break
  blob+=chunk
 after=os.fstat(fd);named=path.lstat();assert (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns)==(named.st_dev,named.st_ino,named.st_size,named.st_mtime_ns)
 assert len(blob)==before.st_size and hashlib.sha256(blob).hexdigest()==EXPECTED
finally:os.close(fd)
wire=base64.b64encode(gzip.compress(blob,mtime=0)).decode();assert len(wire)<900000
print(json.dumps({'sha256':EXPECTED,'gzipBase64':wire}))
'''.replace('FILE',repr(receipt['output'])).replace('EXPECTED',repr(receipt['sha256']))
command="import base64,hashlib;_b=base64.b64decode('"+base64.b64encode(linux.encode()).decode()+"');assert hashlib.sha256(_b).hexdigest()=='"+hashlib.sha256(linux.encode()).hexdigest()+"';exec(compile(_b,'<readonly-exact-native-evidence-export>','exec'))"
q=lambda s:"'"+s.replace("'","''")+"'"
args='--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+command+'"'
ps=Path('.insrc/tmp/t16-wsl/verify-runtime.ps1').read_text().split('$root=')[0]+"$wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'\n$export=Run $wsl "+q(args)+" @() 30000 'Restricted'\n$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-"+kind+"-export';export=$export;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n"
(p/'export.ps1').write_text(ps);print('Prepared exact readonly evidence export',kind)
