from pathlib import Path
import json,subprocess,os,time,hashlib,sys,uuid,base64,gzip
root=Path.cwd();p=root/'.insrc/tmp/t17-wsl';native=Path('/home/subho/work/dev/insors/insrc/.insrc/tmp/t9-wsl');env={**os.environ,'PATH':'/home/subho/.local/opt/node-v22.22.1-linux-x64/bin:'+os.environ['PATH']};fixed=json.loads((p/'queue-fixed-hashes.json').read_text());ordinal=1;out=p/'queue-results';out.mkdir(exist_ok=True,mode=0o700)
assert not (p/'queue-state.json').exists(),'Inspect existing exact queue before resuming'
def publish(kind,request=None,trust=None,label=None):
 global ordinal
 job={'kind':kind,'ordinal':ordinal,'jobId':str(uuid.uuid4()),'request':request or {},'trustBase64':base64.b64encode(trust).decode() if trust else ''}
 (p/'queue-state.json').write_text(json.dumps({'lastIssued':job,'label':label,'completedOrdinal':ordinal-1},indent=2))
 tmp=p/'next-job.prepare';tmp.write_text(json.dumps(job,separators=(',',':')));tmp.replace(p/'next-job.json')
 with (p/'queue-dispatches.jsonl').open('a') as f:f.write(json.dumps({'kind':kind,'ordinal':ordinal,'jobId':job['jobId'],'label':label,'fixedScriptSha256':fixed.get(kind,{}).get('sha256'),'requestSha256':hashlib.sha256(json.dumps(request,sort_keys=True).encode()).hexdigest(),'issuedAt':round(time.time()*1000)})+'\n')
 ordinal+=1
 if kind=='stop':return None
 print('queued',kind,label or '',job['jobId'],flush=True);path=native/'results'/(job['jobId']+'.json');until=time.monotonic()+620
 while not path.exists():
  if time.monotonic()>until:raise RuntimeError('Native result unavailable; retain unknown closure: '+job['jobId'])
  time.sleep(1)
 value=json.loads(path.read_text());(out/(str(job['ordinal']).zfill(3)+'-'+kind+'-'+job['jobId']+'.json')).write_text(json.dumps(value,indent=2)+'\n');assert value['queueOrdinal']==job['ordinal'] and value['fixedScriptSha256']==fixed[kind]['sha256'];assert 'error' not in value,value.get('error');return value

def execution(row):
 e=row['execution'];assert e['exitCode']==0,e.get('stderr','')[-3000:];r=json.loads(e['stdout']);assert r['actorsClosed'] and r['kernelNoChildren'];return r['result']
def issue(role):
 subprocess.run(['node',str(p/'issue.mjs'),role],cwd=root,env=env,check=True);return json.loads((p/'request.json').read_text()),(p/'current-trust.json').read_bytes()
try:
 row=publish('main',{'operation':'observe'},label='fresh current native context');observed=execution(row);assert observed['phase']=='observed';assert abs(row['windowsUtcMs']-round(time.time()*1000))<60000,'fresh target clock required';(p/'observed.json').write_text(json.dumps(observed,indent=2)+'\n');print('observed',len(observed['plan']['cases']),'required cases',flush=True)
 request,trust=issue('installer');enrolled=execution(publish('main',request,trust,'genuine qualification enrollment'));assert enrolled['phase']=='enrolled';(p/'enrolled.json').write_text(json.dumps(enrolled,indent=2)+'\n');print('enrolled isolated profile',flush=True)
 for kind in ['changed-native','missing-required']:
  request,trust=issue('qualification');r=execution(publish(kind,request,trust,kind));assert r['negativeCase']==kind and r['expectedRefusal'] and r['exitCode']==1 and r['candidateRestored'] and r['noNewNativeFixtures'];(p/(kind+'-result.json')).write_text(json.dumps(r,indent=2)+'\n');print('pass',kind,'refused before native fixtures; candidate restored; actors closed',flush=True)
 request,trust=issue('qualification');result=execution(publish('main',request,trust,'complete inventoried native matrix'));assert result['phase']=='passed' and result['caseCount']==len(observed['plan']['cases']);(p/'native-run-closed.json').write_text(json.dumps(result,indent=2)+'\n');print('native matrix passed',result['caseCount'],'cases; exact actors closed',flush=True)
 request={'path':result['output'],'sha256':result['sha256']};row=publish('export',request,label='export exact complete result before data disposal');e=row['execution'];assert e['exitCode']==0,e;wire=json.loads(e['stdout']);blob=gzip.decompress(base64.b64decode(wire['gzipBase64']));assert hashlib.sha256(blob).hexdigest()==result['sha256']==wire['sha256'];(p/'native-result.json').write_bytes(blob);r=json.loads(blob);assert r['phase']=='passed' and r['closure']['actorsClosed'] and r['closure']['fixtureClosed'];assert len(r['results'])==result['caseCount'] and all(x['result']=='pass' for x in r['results']);print('exported complete receipt',len(blob),'bytes',flush=True)
 row=publish('dispose-fixtures',request,label='dispose only closed synthetic per-run fixtures after export');e=row['execution'];assert e['exitCode']==0,e;disposed=json.loads(e['stdout']);assert disposed['deletionConfirmed'] and disposed['credentialDeletionConfirmed'] and disposed['metadataHandlesClosed'] and not disposed['productionReleaseAuthority'];(p/'fixture-disposal.json').write_text(json.dumps(disposed,indent=2)+'\n');print('synthetic fixtures and credentials deletion confirmed; source/runtime/enrollment retained',flush=True)
 publish('stop');print('All queued qualification checks complete; await outer worker closure receipt',flush=True)
except BaseException as error:
 if not isinstance(error,RuntimeError) or 'Native result unavailable' not in str(error):publish('stop')
 print('Queue requires investigation:',repr(error),flush=True);raise
