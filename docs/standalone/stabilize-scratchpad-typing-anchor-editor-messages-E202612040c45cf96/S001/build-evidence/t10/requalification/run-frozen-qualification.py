import os,json,subprocess
from pathlib import Path
root=Path('/tmp/.insrc/scratch-typing-qual-gutggcuq');tmp=Path('/tmp/.insrc/scratch-typing-requalification');runs=root/'.insrc/tmp/test-harness/runs';base=os.environ.copy();base['PATH']='/home/subho/.nvm/versions/node/v22.22.1/bin:'+base['PATH']
common={'INSRC_NATIVE_SAVED_TESTS':'1','INSRC_NATIVE_FIND_TESTS':'1','INSRC_NATIVE_FIND_EDGES':'1','INSRC_NATIVE_RAPID_SEARCH':'1','INSRC_NATIVE_FIND_PERFORMANCE':'1','INSRC_NATIVE_NO_AI':'1'}
native=['src/panels/__tests__/scratch-list-native-live.test.ts','src/panels/__tests__/scratch-find-native-edges-live.test.ts','src/panels/__tests__/scratch-find-performance-live.test.ts']
current={'INSRC_NATIVE_DATED_CREATION_TESTS':'1','INSRC_NATIVE_DATED_GUARD_TESTS':'1','INSRC_NATIVE_DATED_ROLLBACK_TESTS':'1','INSRC_DATED_CREATION_NATIVE_EVIDENCE':str(tmp/'creation-final.json'),'INSRC_DATED_GUARD_NATIVE_EVIDENCE':str(tmp/'guard-final.json'),'INSRC_DATED_ROLLBACK_NATIVE_EVIDENCE':str(tmp/'fallback-final.json'),'INSRC_SCRATCH_ROLLBACK_ASSETS':str(tmp/'rollback-final')}
# Check actual names against fixture contracts before execution; fail rather than guess.
for p,key in [('scratch-dated-creation-native.test.ts','INSRC_DATED_CREATION_NATIVE_EVIDENCE'),('scratch-dated-guard-native.test.ts','INSRC_DATED_GUARD_NATIVE_EVIDENCE'),('scratch-dated-rollback-native.test.ts','INSRC_DATED_ROLLBACK_NATIVE_EVIDENCE')]:assert key in (root/'vscode-plugin/src/panels/__tests__'/p).read_text(),key
stages=[('current',{**common,**current,'INSRC_NATIVE_SAVED_TARGET':'current'},native+['src/panels/__tests__/scratch-dated-creation-native.test.ts','src/panels/__tests__/scratch-dated-guard-native.test.ts','src/panels/__tests__/scratch-dated-rollback-native.test.ts']),('floor',{**common,'INSRC_NATIVE_SAVED_TARGET':'floor'},native),('offline',{'INSRC_SCRATCH_PACKAGE_EVIDENCE':str(tmp/'package-final.json'),'INSRC_SCRATCH_VSIX_PATH':str(tmp/'current-final.vsix'),'INSRC_SCRATCH_ROLLBACK_ASSETS':str(tmp/'rollback-final'),'INSRC_SCRATCH_ROLLBACK_EVIDENCE':str(tmp/'rollback-final.json'),'INSRC_TYPING_PANEL_EVIDENCE':str(tmp/'typing-panel-final'),'INSRC_COMPACT_DATE_EVIDENCE':str(tmp/'date-ux-final')},json.loads((tmp/'offline-selectors.json').read_text()))]
stages.sort(key=lambda item: ['offline','current','floor'].index(item[0]))
record=[]
for stage,env,files in stages:
 print('Starting frozen qualification stage:',stage,flush=True);before=set(runs.iterdir());result=subprocess.run(['npm','test','--','--suite=vscode','--concurrency=1','--file-ms=1800000','--run-ms=5400000',*files],cwd=root,env={**base,**env});created=set(runs.iterdir())-before;assert len(created)==1,created;rid=next(iter(created)).name;record.append({'stage':stage,'runId':rid,'code':result.returncode});(tmp/'final-cohort-runs.json').write_text(json.dumps(record,indent=2)+'\n')
 if result.returncode:raise SystemExit(result.returncode)
print('All frozen stages passed',json.dumps(record),flush=True)
