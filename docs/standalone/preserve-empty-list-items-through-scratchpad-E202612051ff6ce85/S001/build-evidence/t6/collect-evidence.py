"""Retain actual native typing results and bind the already-tested exact VSIX."""
import hashlib,json,re,shutil,sys,zipfile
from pathlib import Path
ROOT=Path('/home/subho/work/dev/insors/insrc')
DEST=Path(__file__).resolve().parent
T5=DEST.parent/'t5'
WORK=ROOT/'.insrc/tmp/empty-list-qualification-1ff6ce85'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
read=lambda p:json.loads(Path(p).read_text())
def write(p,x):Path(p).write_text(json.dumps(x,indent=2)+'\n')
def copy(p,d):Path(d).parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,d)
freeze=read(T5/'source-freeze.json')
for p,h in freeze['sources'].items():assert sha(ROOT/p)==h,p
rid=sys.argv[1];run=ROOT/'.insrc/tmp/test-harness/runs'/rid
results=read(run/'results.json');cleanup=read(run/'cleanup.json')
assert not results['incomplete'] and cleanup['confirmedClosed'] and not cleanup['cancellationErrors'] and not cleanup['evidenceErrors']
assert len(results['results'])==1
row=results['results'][0];assert row['code']==0 and not row['timedOut'] and not row['coverageIncomplete']
assert row['coverage']['counts']=={'tests':3,'pass':3,'fail':0,'cancelled':0,'skipped':0,'todo':0}
for name in ['results.json','cleanup.json','prepared.json','child-results.jsonl']:copy(run/name,DEST/'coordinator'/name)
log=ROOT/row['log'];copy(log,DEST/'coordinator/native-typing.tap.txt')
roots=dict(re.findall(r'Retained native typing (rich|dense|ui) qualification: (\S+)',log.read_text()))
assert set(roots)=={'rich','dense','ui'}
package=read(WORK/'package-final.json');assets=package['assetHashes'];archive=WORK/'current-final.vsix'
assert sha(archive)==package['archiveSha256']
for path,h in package['editorDependencyClosure'].items():assert sha(ROOT/'vscode-plugin'/path)==h,path
with zipfile.ZipFile(archive) as z:
 for p,h in assets.items():assert hashlib.sha256(z.read('extension/out/'+p)).hexdigest()==h,p
 assert hashlib.sha256(z.read('extension/out/scratch-validation-host-worker.js')).hexdigest()==package['hostWorkerSha256']
foundation=read(ROOT/'docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json')
assert foundation['qualifiedBrowserAssets']==assets
reports={};profiles=0
for role,root in roots.items():
 root=Path(root);report=read(root/'T11-native-result.json');r=report['results'][0]
 assert report['passed'] and report['role']==role and report['coordinator']['runId']==rid
 assert r['passed'] and r['exitCode']==0 and not r['timedOut'] and r['disposal']['state']=='confirmed'
 assert report['probe']['baseAssets']==assets
 for path,h in report['sourceHashes'].items():assert sha(ROOT/'vscode-plugin/src/panels/__tests__/fixtures'/path)==h,path
 target=DEST/'final'/role
 for pattern in ['*.json','*.md','*.png','*.cpuprofile']:
  for p in root.glob(pattern):copy(p,target/p.name)
 copy(root/role/'code.log',target/'native-code.log.txt')
 copy(root/'extension/out/scratch-editor/native-typing-observer.json',target/'native-typing-observer.json')
 if role!='ui':
  corpus=root/(role+'-original.md');assert corpus.stat().st_size==1048576 and sha(corpus)==r['corpus']['sha256']
  assert len(r['trace']['samples'])==20 and r['medianRenderMs']<=150 and r['deliberateIdleMs']==2000
  files=list(root.glob(role+'-input-*.cpuprofile'));assert len(files)==20
  for p in files:
   profile=read(p)['profile'];assert profile['nodes'] and profile['samples'];profiles+=1
 reports[role]={'report':str((target/'T11-native-result.json').relative_to(DEST)),'sha256':sha(target/'T11-native-result.json'),'retainedRoot':str(root),'medianRenderMs':r.get('medianRenderMs'),'p95ProcessingMs':r.get('p95ProcessingMs'),'samples':len(r.get('trace',{}).get('samples',[])),'openMs':r['openMs']}
assert profiles==40
for name in ['package-final.json','rollback-final.json','fallback-final.json']:copy(WORK/name,DEST/name)
write(DEST/'source-manifest.json',{'frozenSourceManifest':'../t5/source-freeze.json','sha256':sha(T5/'source-freeze.json'),'sources':freeze['sources'],'qualifiedBrowserAssets':assets,'shippedHostWorkerSha256':package['hostWorkerSha256'],'archive':{'path':str(archive),'sha256':sha(archive)}})
write(DEST/'qualification.json',{'story':'1ff6ce85c7138330/s1','task':'t6','passed':True,'runId':rid,'tests':3,'skipped':0,'confirmedClosed':True,'native':reports,'cpuProfiles':profiles,'coherentPackage':{'path':str(archive),'sha256':sha(archive),'testedOfflineRun':read(T5/'offline-result.json')['runId'],'sourceInputsUnchanged':len(freeze['sources']),'exactArchiveAndDependencyClosureVerified':True},'legacyAndCurrentRecovery':'Reuse exact-source current/floor native empty-list recovery bindings in t5 plus tested mixed-runtime refusal and rollback; original records retained, no migration or implicit source application.','measurement':'Original 1MiB rich/dense corpora,20trusted edits each,40actual CPU profiles. Median render<=150ms. Actual2000ms silence retained separately from processing/ack. Processing p95 is reported, not conflated with render or the separate t5 performance checks.','limits':'Linux private-display native Chromium; composition coverage is not an OS IME engine qualification or another platform. Source unchanged; installation awaits human BUILD approval.'})
write(DEST/'evidence-sha256.json',{str(p.relative_to(DEST)):sha(p) for p in sorted(DEST.rglob('*')) if p.is_file() and p.name!='evidence-sha256.json'})
print(json.dumps({'runId':rid,'profiles':profiles,'native':reports},indent=2))
