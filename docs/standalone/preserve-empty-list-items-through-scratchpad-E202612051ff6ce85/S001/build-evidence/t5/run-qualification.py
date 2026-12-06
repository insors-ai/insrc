"""Serial owned-coordinator qualification; no active manifest refresh here."""
import hashlib,json,os,re,shutil,subprocess,sys
from pathlib import Path

ROOT=Path('/home/subho/work/dev/insors/insrc')
HERE=Path(__file__).resolve().parent
WORK=ROOT/'.insrc/tmp/empty-list-qualification-1ff6ce85'
RUNS=ROOT/'.insrc/tmp/test-harness/runs'
EPIC=ROOT/'docs/epics/linked-scratchpads-vs-code-E202611162846f076'
WORK.mkdir(parents=True,exist_ok=True)
def read(p):return json.loads(Path(p).read_text())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,x):Path(p).write_text(json.dumps(x,indent=2)+'\n')
def rel(p):return str(Path(p).relative_to(ROOT))
def inputs():
 q=read(EPIC/'S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json')
 f=read(EPIC/'S004/qualification/t9/T9-FREEZE.json')
 names=set(q['sourceSha256'])|set(q['unchangedAuthoritySha256'])|set(q['frozenBuildInputs'])
 for k in ['product','fixturesAndCorpora','nativeFallbackTestTool','auditTool']:names.update(f[k])
 for task in ['t4','t5']:names.update(read(EPIC/('S004/qualification/'+task+'/native-source-manifest.json'))['sources'])
 names.update(rel(p) for p in (ROOT/'vscode-plugin/src/panels').rglob('*') if p.is_file())
 names.update([rel(Path(__file__).resolve()),rel(HERE/'offline-selectors.json')])
 return {p:sha(ROOT/p) for p in sorted(names)}
def verify():
 for p,h in read(HERE/'source-freeze.json')['sources'].items():assert sha(ROOT/p)==h,'Qualification input drift: '+p
def retain(stage,rid):
 src=RUNS/rid;dst=HERE/'raw'/stage/rid;dst.mkdir(parents=True,exist_ok=True)
 evidence=[]
 def copy(p,name):
  out=dst/name;shutil.copy2(p,out);evidence.append({'path':rel(out),'sha256':sha(out)})
 for name in ['results.json','cleanup.json','prepared.json','child-results.jsonl']:
  if(src/name).exists():copy(src/name,name)
 r=read(src/'results.json');text=''
 for i,row in enumerate(r['results']):
  log=ROOT/row['log'];copy(log,'test-'+str(i)+'.tap.txt');text+=log.read_text()
 bindings=[]
 for pattern,report in [(r'Retained (?:floor|current) (?:authoring|native|lifecycle) evidence: (\S+)','S002-native-result.json'),(r'Retained (?:floor|current) Find edges: (\S+)','S003-find-edges-result.json'),(r'Retained (?:floor|current) scratch-(?:find|editor)-performance-host.ts: (\S+)','S003-performance-result.json'),(r'Retained native empty-list (?:current|floor) evidence: (\S+)','empty-list-qualification.json'),(r'Retained (?:current|floor) codec2/3 journal rollback evidence: (\S+)','journal-rollback-qualification.json')]:
  for root in re.findall(pattern,text):
   p=Path(root)/report
   if p.exists():
    copy(p,Path(root).name+'-'+report);bindings.append({'root':root,'path':rel(dst/(Path(root).name+'-'+report)),'sha256':sha(p)})
 counts={k:sum(row['coverage']['counts'].get(k,0) for row in r['results']) for k in ['tests','pass','fail','skipped','cancelled','todo'] if all('counts' in row.get('coverage',{}) for row in r['results'])}
 closure=read(src/'cleanup.json')
 return {'stage':stage,'runId':rid,'files':len(r['results']),'counts':counts,'incomplete':r['incomplete'],'closure':closure,'evidence':evidence,'bindings':bindings}

stage=sys.argv[1]
if stage=='freeze':
 assert not(HERE/'source-freeze.json').exists(),'Keep the old freeze; create a new revision explicitly after any source fix.'
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 write(HERE/'source-freeze.json',{'commit':head,'sources':inputs(),'tempReadiness':'insrc_temp_readiness returned status failed; existing owned checkout coordinator/retained process harness used, with confirmed actor closure required.','workRoot':str(WORK)})
 print('Frozen',len(read(HERE/'source-freeze.json')['sources']),'source/tool inputs',flush=True);sys.exit()
verify()
env=os.environ.copy();env['PATH']='/home/subho/.nvm/versions/node/v22.22.1/bin:'+env['PATH']
common={'INSRC_NATIVE_SAVED_TESTS':'1','INSRC_NATIVE_FIND_TESTS':'1','INSRC_NATIVE_FIND_EDGES':'1','INSRC_NATIVE_RAPID_SEARCH':'1','INSRC_NATIVE_FIND_PERFORMANCE':'1','INSRC_NATIVE_NO_AI':'1'}
native=['src/panels/__tests__/scratch-list-native-live.test.ts','src/panels/__tests__/scratch-find-native-edges-live.test.ts','src/panels/__tests__/scratch-find-performance-live.test.ts']
if stage=='offline':
 files=read(HERE/'offline-selectors.json')
 env.update({'INSRC_SCRATCH_PACKAGE_EVIDENCE':str(WORK/'package-final.json'),'INSRC_SCRATCH_VSIX_PATH':str(WORK/'current-final.vsix'),'INSRC_SCRATCH_ROLLBACK_ASSETS':str(WORK/'rollback-final'),'INSRC_SCRATCH_ROLLBACK_EVIDENCE':str(WORK/'rollback-final.json'),'INSRC_TYPING_PANEL_EVIDENCE':str(WORK/'typing-panel-final'),'INSRC_COMPACT_DATE_EVIDENCE':str(WORK/'date-ux-final'),'INSRC_RECOVERY_UX_EVIDENCE':str(ROOT/'docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/UX-recovery')})
elif stage in ['current','floor']:
 env.update(common);env['INSRC_NATIVE_SAVED_TARGET']=stage;files=list(native)
 if stage=='current':
  files+=['src/panels/__tests__/scratch-dated-creation-native.test.ts','src/panels/__tests__/scratch-dated-guard-native.test.ts','src/panels/__tests__/scratch-dated-rollback-native.test.ts','src/panels/__tests__/scratch-empty-list-native.test.ts','src/panels/__tests__/scratch-empty-list-rollback-native.test.ts']
  env.update({'INSRC_NATIVE_EMPTY_LIST_TESTS':'1','INSRC_NATIVE_EMPTY_LIST_ROLLBACK':'1','INSRC_SCRATCH_PACKAGE_EVIDENCE':str(WORK/'package-final.json'),'INSRC_NATIVE_DATED_CREATION_TESTS':'1','INSRC_NATIVE_DATED_GUARD_TESTS':'1','INSRC_NATIVE_DATED_ROLLBACK_TESTS':'1','INSRC_DATED_CREATION_NATIVE_EVIDENCE':str(WORK/'creation-final.json'),'INSRC_DATED_GUARD_NATIVE_EVIDENCE':str(WORK/'guard-final.json'),'INSRC_DATED_ROLLBACK_NATIVE_EVIDENCE':str(WORK/'fallback-final.json'),'INSRC_SCRATCH_ROLLBACK_ASSETS':str(WORK/'rollback-final')})
else:raise SystemExit('Unknown qualification stage')
before=set(RUNS.iterdir())
print('Starting',stage,'via owned coordinator on frozen sources',flush=True)
result=subprocess.run(['npm','test','--','--suite=vscode','--concurrency=1','--file-ms=1800000','--run-ms=5400000',*files],cwd=ROOT,env=env)
created=set(RUNS.iterdir())-before;assert len(created)==1,created
rid=next(iter(created)).name;record=retain(stage,rid);record['exitCode']=result.returncode
write(HERE/(stage+'-result.json'),record)
verify()
if result.returncode:raise SystemExit(result.returncode)
assert not record['incomplete'] and record['closure']['confirmedClosed'] and not record['closure']['cancellationErrors'] and not record['closure']['evidenceErrors']
assert record['counts']['skipped']==record['counts']['fail']==record['counts']['cancelled']==0
print(stage,'passed',record['counts'],'run',rid,flush=True)
