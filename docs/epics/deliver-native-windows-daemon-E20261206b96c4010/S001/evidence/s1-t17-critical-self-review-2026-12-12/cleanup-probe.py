import pathlib,json,os,stat,sys,uuid,hashlib,io,tempfile,contextlib
source=pathlib.Path('docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-native-2026-12-12/controller-source/prepare-queue.py').read_text()
code=source.split("programs['dispose-fixtures']=r\"\"\"",1)[1].split('\"\"\".replace',1)[0]
with tempfile.TemporaryDirectory(prefix='review-cleanup-',dir=pathlib.Path('.insrc/tmp').resolve()) as tmp:
 home=pathlib.Path(tmp);namespace=home/'authorized';other=home/'other';work=home/'evidence';work.mkdir(mode=0o700);install=str(uuid.uuid4());run=str(uuid.uuid4())
 for base in [namespace,other]:
  base.mkdir(mode=0o700);parent=base/'anchors'/install/'native-fixtures'/run;parent.mkdir(parents=True,mode=0o700)
  for x in [base/'anchors',base/'anchors'/install,base/'anchors'/install/'native-fixtures']:x.chmod(0o700)
  (parent/'marker.txt').write_text('authorized fixture' if base==namespace else 'unrelated private data')
 root=namespace/'anchors'/install/'native-fixtures'/run;report={'phase':'passed','closure':{'actorsClosed':True,'fixtureClosed':True,'disposition':'retained-private-fixtures','root':str(root),'receipts':[{'actorsClosed':True,'kernelNoChildren':True}]},'results':[{'result':'pass','observed':{'credential':'synthetic-crud-deletion-confirmed'}}],'plan':{'cases':[{}]}}
 blob=json.dumps(report).encode();path=work/('native-result-'+str(uuid.uuid4())+'.json');path.write_bytes(blob);request={'path':str(path),'sha256':hashlib.sha256(blob).hexdigest()}
 program=code.replace('WORK',repr(str(work))).replace('NAMESPACE',repr(str(namespace)))
 real_open=os.open;swapped=False
 def race_open(name,flags,*args,**kwargs):
  global swapped
  if str(name)==str(namespace/'anchors') and not swapped:
   namespace.rename(home/'authorized-original');namespace.symlink_to(other,target_is_directory=True);swapped=True
  return real_open(name,flags,*args,**kwargs)
 saved_stdin=sys.stdin;stdout=io.StringIO();os.open=race_open;sys.stdin=io.StringIO(json.dumps(request))
 try:
  with contextlib.redirect_stdout(stdout):exec(compile(program,'<retained-disposal-program>','exec'),{})
 finally:os.open=real_open;sys.stdin=saved_stdin
 receipt=json.loads(stdout.getvalue());original=home/'authorized-original'/'anchors'/install/'native-fixtures'/run;unrelated=other/'anchors'/install/'native-fixtures'/run
 result={'kind':'t17-review-cleanup-ancestor-race-v1','interposition':'Replace namespace by symlink after namespace fd pin, before opening anchors by absolute path','raceInjected':swapped,'controllerReportedDeletion':receipt['deletionConfirmed'],'authorizedOriginalStillExists':original.exists(),'unrelatedSiblingDeleted':not unrelated.exists(),'allPathsInsideDisposableReviewFixture':True,'scope':'Local deterministic race model; no VM or product data touched'}
 assert swapped and receipt['deletionConfirmed'] and original.exists() and not unrelated.exists();print(json.dumps(result))
