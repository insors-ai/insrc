# Copyright (c) Procix Software India. Licensed under the MIT License.
# Explicit development fixture only. Never an installer, admission or cleanup API.
import base64, hashlib, json, os, pathlib, platform, pwd, shutil, stat, subprocess, sys, tempfile

def main():
 data=json.loads(sys.stdin.buffer.read(262145));mode=sys.argv[1];home=pwd.getpwuid(os.geteuid()).pw_dir
 if mode=='prepare':
  root=pathlib.Path(tempfile.mkdtemp(prefix='.insrc-wsl-signed-t5-',dir=home));identity=os.lstat(root)
  owner=dict(token=data['token'],device=str(identity.st_dev),inode=str(identity.st_ino),uid=os.geteuid())
  marker=root/'fixture-owner.json';marker.write_text(json.dumps(owner));marker.chmod(0o600)
  source=root/'source-actor.c';source.write_bytes(base64.b64decode(data['sourceActor']))
  actor=root/'source-actor';built=subprocess.run(['/usr/bin/cc','-O2','-std=c11','-o',str(actor),str(source)],capture_output=True,timeout=60)
  if built.returncode:raise RuntimeError('fixture compiler failed: '+built.stderr.decode(errors='replace')[:1024])
  roots={role:str(root/role) for role in ('state','runtime','source','build','fixture')}
  for p in roots.values():os.mkdir(p,0o700)
  profile=dict(profile='s1-t5-signed-development-only',kernelRelease='6.18.58.1-microsoft-standard-WSL2',kernelVersion='#1 SMP PREEMPT_DYNAMIC Tue Oct 27 00:24:11 UTC 2026',distributionRelease='ubuntu:24.04:Ubuntu 24.04.5 LTS',glibcVersion='2.39',hostBuild=data['hostBuild'],wslVersion=data['wslVersion'],wslExecutableVersion=data['wslExecutableVersion'],contextProbeSha256=data['contextProbeSha256'],sourceActorPath=str(actor),sourceActorSha256=hashlib.sha256(actor.read_bytes()).hexdigest())
  original=base64.b64decode(data['probe']).decode('utf-8');prepared=original.replace("POLICY_WIRE = '__INSRC_WSL_PREFLIGHT_POLICY_V1__'",'POLICY_WIRE = '+repr(json.dumps(profile,separators=(',',':'))))
  request=dict(version=1,user=pwd.getpwuid(os.geteuid()).pw_name,home=home,roots=roots)
  print(json.dumps(dict(stage=str(root),owner=owner,profile=profile,request=request,requestBase64=base64.b64encode(json.dumps(request,separators=(',',':')).encode()).decode(),preparedProbeBase64=base64.b64encode(prepared.encode()).decode()),separators=(',',':')));return
 root=pathlib.Path(data['stage']);info=os.lstat(root)
 if root.parent!=pathlib.Path(home) or not root.name.startswith('.insrc-wsl-signed-t5-') or not stat.S_ISDIR(info.st_mode) or info.st_uid!=os.geteuid() or stat.S_IMODE(info.st_mode)!=0o700:raise RuntimeError('fixture ownership refused')
 expected=data['owner'];actual=json.loads((root/'fixture-owner.json').read_text())
 if actual!=expected or actual['device']!=str(info.st_dev) or actual['inode']!=str(info.st_ino) or actual['uid']!=os.geteuid():raise RuntimeError('fixture identity changed')
 if os.listdir(root/'fixture'):raise RuntimeError('unclosed capability fixture retained')
 if mode=='inspect':print('{"fixtureEmpty":true}');return
 if mode!='cleanup':raise RuntimeError('unknown fixture operation')
 shutil.rmtree(root)
 print(json.dumps(dict(currentLinuxFixtureCleanupConfirmed=not root.exists()),separators=(',',':')))
if __name__=='__main__':main()
