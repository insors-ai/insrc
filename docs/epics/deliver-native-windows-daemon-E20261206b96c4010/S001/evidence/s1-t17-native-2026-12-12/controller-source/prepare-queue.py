from pathlib import Path
import json,hashlib,base64,ast,re
p=Path('.insrc/tmp/t17-wsl');original=Path('/home/subho/work/dev/insors/insrc');config=json.loads((p/'fixture-config.json').read_text());record=json.loads((p/'candidate-inventory.json').read_text());host=json.loads(Path('.insrc/tmp/t16-wsl/host-config.json').read_text());q=lambda s:"'"+s.replace("'","''")+"'"
base=(p/'queue-owned-driver.py').read_text()
def negative(kind,path):
 s=base
 setup="""assert _operation=='run'
_target=pathlib.Path(TARGET);_expected=EXPECTED;_before=_target.stat();_bytes=_target.read_bytes();assert hashlib.sha256(_bytes).hexdigest()==_expected
_backup=pathlib.Path(config['work'])/('negative-original-'+str(uuid.uuid4()))
_fixtureBefore=sorted(str(x) for x in pathlib.Path(NAMESPACE).glob('anchors/*/native-fixtures/*'))
""".replace('TARGET',repr(record['checkout']+'/'+path)).replace('EXPECTED',repr(next(n['sha256'] for n in record['inventory']['natives'] if n['path']==path))).replace('NAMESPACE',repr(config['namespaceRoot']))
 if kind=='changed-native':
  setup+="with _backup.open('xb') as f:os.chmod(_backup,0o600);f.write(_bytes);f.flush();os.fsync(f.fileno())\nwith _target.open('r+b') as f:f.seek(-1,2);f.write(bytes([_bytes[-1]^1]));f.flush();os.fsync(f.fileno())\n"
  restore="with _target.open('r+b') as f:f.write(_bytes);f.truncate();f.flush();os.fsync(f.fileno())\nos.utime(_target,ns=(_before.st_atime_ns,_before.st_mtime_ns))"
 else:
  setup+="os.rename(_target,_backup)\n";restore="os.rename(_backup,_target)"
 # Mutate only after all fixed entry/runtime/kernel-owner pins have been checked.
 s=s.replace("wrapper=r\"\"\"",setup+"\nwrapper=r\"\"\"")
 old="sys.stdout.buffer.write(chunks[0]);sys.stderr.buffer.write(chunks[1])"
 new="""reason=chunks[1].decode(errors='replace')
  assert code==1 and 'WSL admission refused: artifact' in reason and 'native inventory changed fields:' in reason,'unexpected negative-case exit: '+str(code)+' '+reason[-1500:]
  print(json.dumps({'expectedRefusal':True,'exitCode':code,'reason':reason[-2400:],'inventoryDriftDiagnostic':next(x for x in reason.splitlines() if x.startswith('native inventory changed fields:'))}));code=0"""
 assert old in s;s=s.replace(old,new)
 line=next(x for x in s.splitlines() if x.startswith("output,adopted=functions['build_owner']"))
 cleanup=restore+"\nassert hashlib.sha256(_target.read_bytes()).hexdigest()==_expected\n_fixtureAfter=sorted(str(x) for x in pathlib.Path("+repr(config['namespaceRoot'])+").glob('anchors/*/native-fixtures/*'));assert _fixtureBefore==_fixtureAfter,'negative case created native fixtures'"
 s=s.replace(line,"try:\n "+line+"\nfinally:\n "+cleanup.replace('\n','\n '))
 s=s.replace("result=json.loads(output)","result=json.loads(output);result.update({'negativeCase':"+repr(kind)+",'candidateRestored':True,'noNewNativeFixtures':True,'nativeFile':"+repr(path)+"})")
 return s
programs={'main':base,'changed-native':negative('changed-native','node_modules/fs-ext/build/Release/fs_ext.node'),'missing-required':negative('missing-required','node_modules/keytar/build/Release/keytar.node')}
for kind,code in programs.items():
 compile(code,kind,'exec')
 for node in ast.walk(ast.parse(code)):
  if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='wrapper' for t in node.targets):compile(ast.literal_eval(node.value),kind+'-wrapper','exec')
 (p/('fixed-'+kind+'.py')).write_text(code)
# Exact read-only result export, restricted to this fixture's final receipt files.
programs['export']=r'''import pathlib,os,json,hashlib,gzip,base64,stat,sys
request=json.load(sys.stdin);assert set(request)=={'path','sha256'}
path=pathlib.Path(request['path']);assert path.parent==pathlib.Path(WORK) and path.name.startswith('native-result-') and path.suffix=='.json'
fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
try:
 before=os.fstat(fd);assert stat.S_ISREG(before.st_mode) and before.st_uid==os.getuid() and 0<before.st_size<=16777216
 blob=b''
 while len(blob)<=16777216:
  chunk=os.read(fd,65536)
  if not chunk:break
  blob+=chunk
 after=os.fstat(fd);named=path.lstat();assert (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns)==(named.st_dev,named.st_ino,named.st_size,named.st_mtime_ns)
 assert len(blob)==before.st_size and hashlib.sha256(blob).hexdigest()==request['sha256']
finally:os.close(fd)
wire=base64.b64encode(gzip.compress(blob,mtime=0)).decode();assert len(wire)<900000
print(json.dumps({'sha256':request['sha256'],'gzipBase64':wire}))
'''.replace('WORK',repr(config['work']))
# Private test-data disposal after a passed suite and external receipt export.
# This is not application/S8 release authority and cannot address another root.
programs['dispose-fixtures']=r"""import pathlib,os,json,hashlib,stat,sys,shutil,uuid
request=json.load(sys.stdin);assert set(request)=={'path','sha256'}
path=pathlib.Path(request['path']);assert path.parent==pathlib.Path(WORK) and path.name.startswith('native-result-') and path.suffix=='.json'
blob=path.read_bytes();assert len(blob)<=16777216 and hashlib.sha256(blob).hexdigest()==request['sha256'];report=json.loads(blob)
assert report['phase']=='passed' and report['closure']['actorsClosed'] and report['closure']['fixtureClosed'] and report['closure']['disposition']=='retained-private-fixtures'
assert len(report['results'])==len(report['plan']['cases']) and all(x['result']=='pass' for x in report['results'])
assert all(r['actorsClosed'] and r['kernelNoChildren'] for r in report['closure']['receipts'])
base=pathlib.Path(NAMESPACE)/'anchors';root=pathlib.Path(report['closure']['root']);parts=root.relative_to(base).parts;assert len(parts)==3 and parts[1]=='native-fixtures'
assert str(uuid.UUID(parts[0]))==parts[0] and str(uuid.UUID(parts[2]))==parts[2]
assert root.resolve()==root and shutil.rmtree.avoids_symlink_attacks
pins=[]
try:
 for parent in [pathlib.Path(NAMESPACE),base,base/parts[0],root.parent,root]:
  fd=os.open(parent,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW);pins.append(fd);info=os.fstat(fd);assert info.st_uid==os.getuid()==1000 and stat.S_ISDIR(info.st_mode) and not info.st_mode&0o077
 before=os.fstat(pins[-1]);named=os.stat(root.name,dir_fd=pins[-2],follow_symlinks=False);assert (before.st_dev,before.st_ino)==(named.st_dev,named.st_ino)
 shutil.rmtree(root.name,dir_fd=pins[-2])
 try:os.stat(root.name,dir_fd=pins[-2],follow_symlinks=False);raise RuntimeError('synthetic fixture still present')
 except FileNotFoundError:pass
 assert os.fstat(pins[-1]).st_nlink==0
 receipt={'phase':'synthetic-fixtures-deleted','root':str(root),'device':before.st_dev,'inode':before.st_ino,'sourceReceiptSha256':request['sha256'],'caseCount':len(report['results']),'deletionConfirmed':True,'credentialDeletionConfirmed':any(r['observed'].get('credential')=='synthetic-crud-deletion-confirmed' for r in report['results']),'sourceRuntimeEnrollmentRetained':True,'productionReleaseAuthority':False}
finally:
 for fd in reversed(pins):os.close(fd)
receipt['metadataHandlesClosed']=True;print(json.dumps(receipt))
""".replace('WORK',repr(config['work'])).replace('NAMESPACE',repr(config['namespaceRoot']))
assetsfile=original/'.insrc/tmp/t9-wsl/served-assets.json';assets=json.loads(assetsfile.read_text());table={}
prefix=Path('.insrc/tmp/t16-wsl/verify-runtime.ps1').read_text().split('$root=')[0]
for kind,code in programs.items():
 command="import base64,hashlib;_b=base64.b64decode('"+base64.b64encode(code.encode()).decode()+"');assert hashlib.sha256(_b).hexdigest()=='"+hashlib.sha256(code.encode()).hexdigest()+"';exec(compile(_b,'<fixed-t17-native-owner>','exec'))"
 args='--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+command+'"'
 ps=prefix+"$root="+q(host['assetRoot'])+"\nif($fixtureJob.trustBase64){[IO.File]::WriteAllBytes((Join-Path $root 'wsl-authority-trust.v1.json'),[Convert]::FromBase64String($fixtureJob.trustBase64))}\n$pins=@()\ntry{\n"
 for path,sha in [(host['assetRoot']+'\\bootstrap.exe',config['bootstrapSha256']),(host['assetRoot']+'\\wsl-linux-bootstrap.py','e3d792f8e3dd53d1b4cd8452591d3bf4ad6f01c42eadcdc1b1f5cca6c88c164d')]:
  ps+="$pin=[IO.File]::Open("+q(path)+",[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read);$pins+=,$pin;if((Hash "+q(path)+") -cne "+q(sha)+"){throw 'fixed native image pin'}\n"
 ps+="$inputBytes=$utf8.GetBytes(($fixtureJob.request|ConvertTo-Json -Depth 16 -Compress));if($inputBytes.Length -gt 65536){throw 'native request bound'}\n$wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'\n$execution=Run $wsl "+q(args)+" $inputBytes 370000 'Restricted'\n$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-queue-"+kind+"';execution=$execution;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n}finally{foreach($pin in $pins){$pin.Dispose()}}\n$result\n"
 path=p/('fixed-'+kind+'.ps1');path.write_text(ps);name='t17-fixed-'+kind+'.ps1';assets[name]=str(path.resolve());table[kind]={'asset':name,'sha256':hashlib.sha256(ps.encode()).hexdigest()}
worker=Path('.insrc/tmp/t16-wsl/queue-worker.ps1').read_text();worker=re.sub(r"^\$allowed=.*?\|ConvertFrom-Json$",lambda _:"$allowed="+q(json.dumps(table,separators=(',',':')))+"|ConvertFrom-Json",worker,flags=re.M);worker=worker.replace('t16-next-job.json','t17-next-job.json').replace('t16-fixed-queue-closed','t17-fixed-queue-closed')
(p/'queue-worker.ps1').write_text(worker);(p/'queue-fixed-hashes.json').write_text(json.dumps(table,indent=2));(p/'next-job.json').write_text(json.dumps({'kind':'wait'}));assets['t17-next-job.json']=str((p/'next-job.json').resolve());assetsfile.write_text(json.dumps(assets));print('Prepared frozen T17 queue:',list(table),'with pinned native owner, metadata observation, two actual candidate refusals, bounded export')
