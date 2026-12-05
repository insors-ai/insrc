import hashlib,json,pathlib,re,shutil,sys
repo=pathlib.Path('/home/subho/work/dev/insors/insrc')
qual=pathlib.Path('/tmp/.insrc/scratch-typing-qual-gutggcuq')
dest=repo/'docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/build-evidence/t11'
runs=qual/'.insrc/tmp/test-harness/runs'
rid=sys.argv[1]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_text())
write=lambda p,v:p.write_text(json.dumps(v,indent=2)+'\n')
def coordinator(run,target):
 target.mkdir(parents=True,exist_ok=True)
 for name in ['results.json','cleanup.json','prepared.json','child-results.jsonl']:
  if (run/name).exists():shutil.copy2(run/name,target/name)
 for log in run.glob('*.log'):shutil.copy2(log,target/(log.name+'.txt'))
 if (run/'actors').exists():shutil.copytree(run/'actors',target/'actors',dirs_exist_ok=True)
 return read(run/'results.json'),read(run/'cleanup.json')
dest.mkdir(parents=True,exist_ok=True)
result,cleanup=coordinator(runs/rid,dest/'final/coordinator')
assert cleanup['confirmedClosed'] and all(x['code']==0 and not x['timedOut'] for x in result['results'])
counts=[x['coverage']['counts'] for x in result['results']]
assert sum(x['pass'] for x in counts)==4 and all(x['skipped']==0 and x['fail']==0 for x in counts),counts
text='\n'.join(p.read_text() for p in (runs/rid).glob('*scratch-typing-native-live*.log'))
roots=dict(re.findall(r'Retained native typing (rich|dense|ui) qualification: (\S+)',text));assert set(roots)=={'rich','dense','ui'},roots
reports={}
for role,root in roots.items():
 root=pathlib.Path(root);target=dest/'final'/role;target.mkdir(parents=True,exist_ok=True)
 report=read(root/'T11-native-result.json');assert report['passed'] and report['role']==role
 r=report['results'][0];assert r['passed'] and r['disposal']['state']=='confirmed' and r['exitCode']==0 and not r['timedOut']
 for pattern in ['*.json','*.md','*.png','*.cpuprofile']:
  for path in root.glob(pattern):shutil.copy2(path,target/path.name)
 shutil.copy2(root/role/'code.log',target/'native-code.log.txt')
 shutil.copy2(root/'extension/out/scratch-editor/native-typing-observer.json',target/'native-typing-observer.json')
 reports[role]={'path':str((target/'T11-native-result.json').relative_to(dest)),'sha256':sha(target/'T11-native-result.json'),'root':str(root),'renderMedianMs':r.get('medianRenderMs'),'processingP95Ms':r.get('p95ProcessingMs'),'openMs':r['openMs'],'samples':len(r.get('trace',{}).get('samples',[])),'runtimeAssets':r['runtimeAssets'],'coordinatorRunId':report['coordinator']['runId']}
previous=read(repo/'docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json')
foundation=previous['sourceFreeze']
for path,expected in foundation.items():assert sha(repo/path)==sha(qual/path)==expected,path
newfiles=sorted(str(p.relative_to(repo)) for p in (repo/'vscode-plugin/src/panels/__tests__').rglob('scratch-typing-native*.ts'))
for path in newfiles:assert sha(repo/path)==sha(qual/path),path
write(dest/'source-manifest.json',{'unchangedQualifiedFoundation':foundation,'newNativeFixtures':{p:sha(repo/p) for p in newfiles},'productionAssets':previous['qualifiedBrowserAssets']})
history=[]
for run in sorted(runs.iterdir(),key=lambda p:p.stat().st_mtime):
 if run.name==rid or not (run/'results.json').exists():continue
 logs=list(run.glob('*scratch-typing-native-live*.log'))
 if not logs:continue
 target=dest/'history'/run.name;old,closed=coordinator(run,target/'coordinator')
 txt='\n'.join(p.read_text() for p in logs)
 oldroots=re.findall(r'Retained native typing (?:qualification|(?:rich|dense|ui) qualification): (\S+)',txt)
 for root in oldroots:
  root=pathlib.Path(root);out=target/root.name;out.mkdir(parents=True,exist_ok=True)
  for pattern in ['*.json','*.png','*.cpuprofile']:
   for p in root.glob(pattern):shutil.copy2(p,out/p.name)
 history.append({'runId':run.name,'results':old['results'],'confirmedClosed':closed['confirmedClosed']})
write(dest/'history/index.json',history)
write(dest/'qualification.json',{'story':'0c45cf96345d12a3/s1','task':'t11','passed':True,'coordinatorRunId':rid,'cases':4,'skipped':0,'confirmedClosed':True,'native':reports,'foundationQualification':'../t10/requalification/final-qualification','foundationSourcesVerified':len(foundation),'freshFoundationRuns':{'offline':'91ec5a09-e4a1-46da-9e62-acfc3168060e','currentNative':'06d20c41-2522-4117-ba23-df01883e5fd9','floorNative':'3ceb8ea9-ac61-4a39-a0f2-98e4ffe6aa50','sourceAudits':'80cf1d58-97a5-40f7-a16b-b948392a2d59'},'method':{'renderer':'Original production bundle hashes bound before test-only procedure-entry observation; observed renderer hash retained. Parser/serializer/intent/hash/Doc JSON counters have positive controls. WebCrypto sizes and real worker messages also observed. Native and browser workers unchanged.','render':'Original beforeinput to first PM DOM mutation and requestAnimationFrame proxy; median <=150ms for each original1MiB corpus/20trusted edits. All raw samples and40CPU profiles retained.','processing':'Actual compiler dispatch after >=2000ms silence to apply acknowledgement. Deliberate silence excluded from processing, retained in raw acknowledgement. No fake clock or raised render bound.','ime':'Native Chromium protocol start/update are trusted; protocol commit compositionend is untrusted and retained as such. Exact committed source and visible caret verified in prose and CodeMirror. This is not an OS IME engine qualification.'},'humanBuildApproval':'pending'})
inventory={str(p.relative_to(dest)):sha(p) for p in sorted(dest.rglob('*')) if p.is_file() and p.name!='evidence-sha256.json'}
write(dest/'evidence-sha256.json',inventory)
print(json.dumps({'runId':rid,'reports':reports,'foundationVerified':len(foundation),'newFixtures':newfiles,'evidenceFiles':len(inventory)},indent=2))
