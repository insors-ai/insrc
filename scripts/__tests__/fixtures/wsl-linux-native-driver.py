import os,sys,pwd,tempfile,base64,json,hashlib,subprocess,pathlib,shutil,time
bundle=json.loads(sys.stdin.buffer.read(262145));home=pwd.getpwuid(os.geteuid()).pw_dir;root=pathlib.Path(tempfile.mkdtemp(prefix='.insrc-wsl-t5-',dir=home));clean=False
result={'kind':'insrc-wsl-linux-native-development-v1','authority':'development fixture; no release qualification or application admission','stage':str(root)}
try:
 source=root/'source-actor.c';source.write_bytes(base64.b64decode(bundle['sourceActor']))
 actor=root/'source-actor';built=subprocess.run(['/usr/bin/cc','-O2','-std=c11','-o',str(actor),str(source)],capture_output=True,timeout=60)
 if built.returncode:raise Exception('compiler:'+built.stderr.decode()[:1500])
 roots={r:str(root/r) for r in ('state','runtime','source','build','fixture')}
 for p in roots.values():os.mkdir(p,0o700)
 profile=dict(profile='s1-t5-development-only',kernelRelease='6.18.58.1-microsoft-standard-WSL2',kernelVersion='#1 SMP PREEMPT_DYNAMIC Tue Oct 27 00:24:11 UTC 2026',distributionRelease='ubuntu:24.04:Ubuntu 24.04.5 LTS',glibcVersion='2.39',hostBuild=bundle['hostBuild'],wslVersion=bundle['wslVersion'],wslExecutableVersion=bundle['wslExecutableVersion'],contextProbeSha256=bundle['contextSha256'],sourceActorPath=str(actor),sourceActorSha256=hashlib.sha256(actor.read_bytes()).hexdigest())
 original=base64.b64decode(bundle['probe']).decode();path=root/'probe.sh'
 def script(policy):path.write_text(original.replace("POLICY_WIRE = '__INSRC_WSL_PREFLIGHT_POLICY_V1__'",'POLICY_WIRE = '+repr(json.dumps(policy,separators=(',',':')))))
 script(profile)
 request=dict(version=1,user=pwd.getpwuid(os.geteuid()).pw_name,home=home,roots=roots)
 b64=lambda v:base64.b64encode(json.dumps(v,separators=(',',':')).encode()).decode()
 cases=[]
 def run(name,req=request,env=None,beforeWire=bundle['beforeBase64']):
  before=os.listdir(roots['fixture']);start=time.monotonic();p=subprocess.run(['/bin/sh',str(path),'observe-v1',str(os.geteuid()),beforeWire,b64(req),bundle['contextPath']],env=os.environ.copy() if env is None else env,capture_output=True,timeout=40)
  value=json.loads(p.stdout);record=dict(name=name,exitCode=p.returncode,elapsedMs=round((time.monotonic()-start)*1000),output=value,diagnostic=p.stderr.decode(errors='replace')[:1024],fixtureUnchanged=os.listdir(roots['fixture'])==before);cases.append(record);return record
 positive=run('full-preflight')
 if positive['exitCode']!=0:raise Exception('positive:'+json.dumps(positive))
 forged=os.environ.copy();forged['WSL_DISTRO_NAME']='forged-native-linux';assert run('forged-distro-hint',env=forged)['exitCode']==0
 nohint=os.environ.copy();nohint.pop('WSL_DISTRO_NAME',None);assert run('distro-hint-removed',env=nohint)['exitCode']==0
 nointerop=os.environ.copy();nointerop.pop('WSL_INTEROP',None);assert run('missing-interop',env=nointerop)['output']['phase']=='unavailable'
 assert run('wrong-user',{**request,'user':'root'})['output']['reason']=='linux-user'
 frame=json.loads(base64.b64decode(bundle['beforeBase64']));frame['observation']['windowsOwnerSid']='S-1-5-21-1-2-3-1001';assert run('wrong-Windows-owner',beforeWire=b64(frame))['exitCode']!=0
 assert run('wrong-home',{**request,'home':'/root'})['output']['reason']=='linux-user'
 foreign={**request,'roots':{**roots,'state':'/mnt/c/Users'}};assert run('host-mounted-root',foreign)['exitCode']!=0
 alias=root/'alias';alias.symlink_to('/mnt/c');assert run('ancestor-symlink',{**request,'roots':{**roots,'state':str(alias/'escape')}})['exitCode']!=0
 script({**profile,'contextProbeSha256':'0'*64});assert run('wrong-context-image-digest')['exitCode']!=0
 script({**profile,'kernelRelease':'unknown-kernel'});assert run('unadmitted-kernel')['output']['reason']=='profile-unrecognized';script(profile)
 assert all(c['fixtureUnchanged'] for c in cases)
 result.update(result='pass',cases=cases,profile=profile,sourceHashes={k:hashlib.sha256(base64.b64decode(bundle[k])).hexdigest() for k in ('probe','sourceActor')});clean=True
except Exception as e:result.update(result='fail',error=str(e))
finally:
 if clean:shutil.rmtree(root)
 result['currentLinuxFixtureCleanupConfirmed']=clean and not root.exists()
print(json.dumps(result,separators=(',',':')))
