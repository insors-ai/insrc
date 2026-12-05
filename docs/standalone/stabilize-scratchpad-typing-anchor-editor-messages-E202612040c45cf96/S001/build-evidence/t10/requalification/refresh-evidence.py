import json, hashlib, shutil, re, sys, datetime
from pathlib import Path
ROOT=Path('/home/subho/work/dev/insors/insrc'); QUAL=Path('/tmp/.insrc/scratch-typing-qual-gutggcuq'); TMP=Path('/tmp/.insrc/scratch-typing-requalification')
BASE=ROOT/'docs/epics/linked-scratchpads-vs-code-E202611162846f076'
DEST=ROOT/'docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/build-evidence/t10/requalification/final-qualification'
def read(p): return json.loads(Path(p).read_text())
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def rel(p): return str(Path(p).relative_to(ROOT))
def write(p,obj):
 p=Path(p);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(obj,indent=2)+'\n')
def copy(src,dst):
 dst=Path(dst);dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst);return dst
def entry(p): return {'path':rel(p),'sha256':sha(p)}
def refreshed(table):
 for p in table:
  assert (ROOT/p).read_bytes()==(QUAL/p).read_bytes(), 'Canonical source drift: '+p
 return {p:sha(ROOT/p) for p in sorted(table)}
def run(stage,rid):
 src=QUAL/'.insrc/tmp/test-harness/runs'/rid;r=read(src/'results.json');c=read(src/'cleanup.json')
 assert not r['incomplete'] and c['confirmedClosed'] and not c['cancellationErrors'] and not c['evidenceErrors']
 assert all(x['code']==0 and not x['timedOut'] and not x['coverageIncomplete'] for x in r['results'])
 out=DEST/stage;files=[copy(src/p,out/p) for p in ['results.json','cleanup.json','prepared.json','child-results.jsonl']]
 for i,x in enumerate(r['results']):files.append(copy(QUAL/x['log'],out/f'test-{i}.tap.txt'))
 counts={k:sum(x['coverage']['counts'].get(k,0) for x in r['results']) for k in ['tests','pass','fail','cancelled','skipped','todo']}
 return {'stage':stage,'runId':rid,'passed':True,'files':len(r['results']),'counts':counts,'sourceFrozen':True,'evidence':[entry(p) for p in files]},r
if len(sys.argv)!=4:raise SystemExit('usage: refresh-evidence.py CURRENT_NATIVE_RUN FLOOR_NATIVE_RUN OFFLINE_RUN')
current,floor,offline=sys.argv[1:]
# Source bytes are verified against the isolated checkout that actually executed these tests.
qpath=BASE/'S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json'; old=read(qpath)
final={}; reports={}
for stage,rid in [('floorNative',floor),('currentNative',current),('offline',offline)]:
 final[stage],reports[stage]=run(stage,rid)
assert final['offline']['files']>=60 and final['offline']['counts']['pass']>=285 and final['offline']['counts']['skipped']==0
bindings=[]
def bind(stage,root,name):
 p=Path(root)/name;data=read(p);assert data.get('passed',data.get('result',{}).get('passed')) is True,p
 for file,h in data.get('sourceHashes',{}).items():assert sha(ROOT/'vscode-plugin/src/panels/__tests__/fixtures'/file)==h,(p,file)
 results=data.get('results',[data.get('result')]);
 for r in results:
  assert r['passed'] and not r.get('timedOut',False) and r.get('disposal',{}).get('state')=='confirmed',p
  assert r['exitCode']==0 or r.get('intentionalRestartCrash') is True,p
 dst=copy(p,DEST/stage/(Path(root).name+'-'+name));bindings.append({'stage':stage,'root':root,'evidence':rel(dst),'sha256':sha(dst)})
 return data
def native_roots(report):
 logfile=next(x['log'] for x in report['results'] if x['file'].endswith('scratch-list-native-live.test.ts'))
 return re.findall(r'Retained (?:floor|current) (?:authoring|native|lifecycle) evidence: (\S+)',(QUAL/logfile).read_text())
for stage in ['floorNative','currentNative']:
 roots=native_roots(reports[stage]);assert len(roots)==3
 for root in roots:bind(stage,root,'S002-native-result.json')
# Both complete cohorts execute against the identical frozen source and test-driver bytes.
for target in ['floor','current']:
 report=reports[target+'Native']
 edgeLog=next(x['log'] for x in report['results'] if x['file'].endswith('scratch-find-native-edges-live.test.ts'))
 edgeRoot=re.search(r'Retained '+target+r' Find edges: (\S+)',(QUAL/edgeLog).read_text()).group(1)
 bind(target+'Edges',edgeRoot,'S003-find-edges-result.json')
 perfLog=next(x['log'] for x in report['results'] if x['file'].endswith('scratch-find-performance-live.test.ts'))
 perfRoots=re.findall(r'Retained '+target+r' scratch-(?:find|editor)-performance-host.ts: (\S+)',(QUAL/perfLog).read_text());assert len(perfRoots)==2
 for root in perfRoots:bind(target+'Performance',root,'S003-performance-result.json')
assert len(bindings)==12
pack=read(TMP/'package-final.json');runtime=pack['assetHashes']
for b in bindings:
 data=read(ROOT/b['evidence'])
 for r in data.get('results',[data.get('result')]):
  for asset,h in runtime.items():assert r['runtimeAssets'][asset]==h,(b['stage'],asset)
# Retain dated exact-history reports and complete product closure, preserving old manifests in history.
product={str(p.relative_to(ROOT)):sha(p) for p in sorted((ROOT/'vscode-plugin/src/panels').glob('*')) if p.is_file()}
for task,filename in [('t4','guard-final.json'),('t5','creation-final.json')]:
 folder=BASE/'S004/qualification'/task;prior=read(folder/'native-source-manifest.json');report=read(TMP/filename)
 for asset,h in runtime.items():assert report['result']['runtimeAssets'][asset]==h,(task,asset)
 for p in prior['sources']:assert (ROOT/p).read_bytes()==(QUAL/p).read_bytes(),p
 manifest={'sources':{**refreshed(prior['sources']),**product},'forwardRefresh':{'story':'0c45cf96345d12a3/s1','task':'t10','coordinatorRun':current,'originalEvidence':'history/before-typing-0c45cf96/','runtimeAssets':report['result']['runtimeAssets'],'sourceChangedRequiresNewQualification':True}}
 write(folder/'native-source-manifest.json',manifest);copy(TMP/filename,folder/'native-final.json')
# Package is the real private test VSIX; shipped CJS worker bytes remain distinct from the native raw worker bundle.
folder=BASE/'S004/qualification/t9';f=read(folder/'T9-FREEZE.json');fallback=read(TMP/'fallback-final.json');rollback=read(TMP/'rollback-final.json')
assert fallback['legacyAssetSha256']==rollback['legacyAssetSha256']==sha(TMP/'rollback-final/legacy.js')
assert pack['archiveSha256']==sha(TMP/'current-final.vsix')
for r in fallback['results']:
 for asset,h in runtime.items():
  if r['role']=='old-fallback' and asset.endswith('/editor.js'):continue
  assert r['runtimeAssets'][asset]==h,(r['role'],asset)
f.update(stage='Fresh qualification of updated scratchpad sources under open 0c45cf96/s1/t10',sourceRoot=str(ROOT),product={**refreshed(f['product']),**product},fixturesAndCorpora=refreshed(f['fixturesAndCorpora']),runtime=runtime,shippedHostWorker=pack['hostWorkerSha256'],rawNativeHostWorker={'runId':current,'sha256':fallback['results'][0]['runtimeAssets']['scratch-validation-host-worker.js'],'scope':'Exact raw worker reported by actual native fallback and rich restore; distinct from shipped worker wrapper'},archive={'path':str(TMP/'current-final.vsix'),'sha256':pack['archiveSha256']},nativeFallbackTestTool=refreshed(f['nativeFallbackTestTool']),auditTool=refreshed(f['auditTool']),legacyNativeAsset={'path':str(TMP/'rollback-final/legacy.js'),'sha256':rollback['legacyAssetSha256']},frozenAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),supersedes='history/before-typing-0c45cf96/T9-FREEZE.json',currentNativeBinding=rel(DEST),forwardRefreshScope='Affected qualification rerun against updated source. No acceptance or source-hash exemption; historical approvals are not new approvals.')
f['tools']={p:sha(p) for p in f['tools']};f['externalManifestInput']={'origin':'Exact current canonical package manifest used by private test package','sha256':sha(ROOT/'vscode-plugin/package.json'),'snapshot':'inputs/package-manifest.json'}
copy(ROOT/'vscode-plugin/package.json',folder/'inputs/package-manifest.json');write(folder/'T9-FREEZE.json',f)
for src,dst in [('package-final.json','package.json'),('rollback-final.json','rollback.json'),('fallback-final.json','native-fallback.json')]:copy(TMP/src,folder/dst)
# Keep historical lifecycle/signoff facts in the immutable prior record, never relabel them as freshly approved.
allSources={str(p.relative_to(ROOT)):sha(p) for p in sorted((ROOT/'vscode-plugin/src/panels').rglob('*')) if p.is_file()}
refreshed(allSources)
q={'story':old['story'],'ownerTask':'Forward requalification inside 0c45cf96345d12a3/s1/t10','updatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'qualificationDirectory':rel(DEST),'sourceSha256':{**refreshed(old['sourceSha256']),**allSources},'unchangedAuthoritySha256':refreshed(old['unchangedAuthoritySha256']),'frozenBuildInputs':refreshed(old['frozenBuildInputs']),'finalQualification':final,'qualifiedBrowserAssets':runtime,'qualifiedAssetBindings':bindings,'currentQualificationPassed':True,'previousQualification':'history/before-typing-0c45cf96/T10-CONSOLIDATED-QUALIFICATION.json','scope':'Fresh native floor/current, Find edges, unchanged full-bound performance, offline contracts, dated exact-history and real package/rollback qualification. Historical human exception and approval status remain in T11-AUTHORITATIVE-INPUTS.json; this report does not approve a BUILD.','sourceFreeze':allSources,'performanceMethod':'Raw acknowledgement includes actual 2000ms silence. Processing is measured from actual compile dispatch; median render <=150ms, processing p95 <=1200ms; all 40 samples retained.'}
# Include original corpus and metrics directly from retained successful raw reports.
q['finalQualificationSummary']={}
for target in ['floor','current']:
 ps=[read(ROOT/b['evidence']) for b in bindings if b['stage']==target+'Performance'];find=next(p['result'] for p in ps if 'cohorts' in p['result']);typing=next(p['result'] for p in ps if 'medianRenderMs' in p['result'])
 q['finalQualificationSummary'][target]={'vscode':ps[0]['version'],'cohorts':find['cohorts'],'typingSamples':len(typing['samples']),'typingMedianRenderMs':typing['medianRenderMs'],'typingP95ProcessingMs':typing['p95ProcessingMs'],'rawTypingP95AckMs':typing['p95AckMs'],'targets':typing['targets'],'originalCorpusAndAllSamplesRetained':True}
write(qpath,q)
print('Refreshed four provenance records from authentic passing evidence:',rel(DEST))
