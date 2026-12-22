# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Actual WSL preflight negatives. Private fixture; no enrollment/app authority.

The missing-capability case installs an unprivileged seccomp filter only in its
owned helper child, then executes the real authenticated source actor. No kernel,
WSL registration, default, system policy or outside process is changed.
"""
import base64, hashlib, json, os, pathlib, pwd, runpy, shutil, stat, sys, tempfile, uuid

SECCOMP = r'''#define _GNU_SOURCE
#include <stddef.h>
#include <errno.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>
int main(int argc,char **argv){
 if(argc!=2)return 125;
 struct sock_filter code[]={
  BPF_STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,arch)),
  BPF_JUMP(BPF_JMP|BPF_JEQ|BPF_K,AUDIT_ARCH_X86_64,1,0),
  BPF_STMT(BPF_RET|BPF_K,SECCOMP_RET_KILL_PROCESS),
  BPF_STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,nr)),
  BPF_JUMP(BPF_JMP|BPF_JEQ|BPF_K,__NR_pidfd_open,0,1),
  BPF_STMT(BPF_RET|BPF_K,SECCOMP_RET_ERRNO|ENOSYS),
  BPF_STMT(BPF_RET|BPF_K,SECCOMP_RET_ALLOW)};
 struct sock_fprog filter={sizeof(code)/sizeof(code[0]),code};
 if(prctl(PR_SET_NO_NEW_PRIVS,1,0,0,0)||prctl(PR_SET_SECCOMP,SECCOMP_MODE_FILTER,&filter))return 125;
 static const char marker[]="insrc t16 seccomp pidfd-open-denied\n";
 if(write(2,marker,sizeof(marker)-1)!=(ssize_t)(sizeof(marker)-1))return 125;
 execl(ACTOR,ACTOR,argv[1],(char*)0);return 125;
}
'''

# The wrapper reports nonzero probe exits without laundering them into passes;
# its supervising subreaper proves ECHILD separately after the real probe closes.
WRAPPER = r'''import json,subprocess,sys,hashlib,os,selectors,time,ctypes,signal
s=json.loads(sys.argv[1]);parent=os.getpid();libc=ctypes.CDLL('libc.so.6')
def setup():
 if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
p=subprocess.Popen(s['argv'],env=s['environment'],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,close_fds=True,preexec_fn=setup)
selector=selectors.DefaultSelector();chunks=[bytearray(),bytearray()];deadline=time.monotonic()+45
try:
 for index,stream in enumerate((p.stdout,p.stderr)):
  os.set_blocking(stream.fileno(),False);selector.register(stream,selectors.EVENT_READ,index)
 while selector.get_map():
  assert time.monotonic()<deadline,'native probe child deadline'
  for key,_ in selector.select(.1):
   data=os.read(key.fd,1024)
   if not data:selector.unregister(key.fileobj)
   else:
    chunks[key.data].extend(data);assert len(chunks[key.data])<=(65536 if key.data==0 else 4096),'native probe output bound'
 code=p.wait(timeout=max(.01,deadline-time.monotonic()))
 wire=json.dumps({'exitCode':code,'stdout':chunks[0].decode(),'stderr':chunks[1].decode(errors='replace')},separators=(',',':')).encode()
 with open(s['output'],'xb') as f:os.chmod(s['output'],0o600);f.write(wire);f.flush();os.fsync(f.fileno())
 print(json.dumps({'output':s['output'],'sha256':hashlib.sha256(wire).hexdigest()}))
finally:
 if p.poll() is None:p.kill()
 p.wait(timeout=3);p.stdout.close();p.stderr.close();selector.close()
'''

def main():
    data=json.load(sys.stdin);assert os.getuid()==os.geteuid()==1000
    os.umask(0o077);home=pwd.getpwuid(1000).pw_dir
    digest=lambda path:hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()
    assert digest(data['monitor'])==data['monitorSha256'] and digest(data['owner'])==data['ownerSha256']
    monitor=runpy.run_path(data['monitor'],run_name='fixture');owner=runpy.run_path(data['owner'],run_name='fixture')
    prep=monitor['Preparation'](1000,home,monitor['mounts'](monitor['read']('/proc/self/mountinfo',1048576)))
    parent=pathlib.Path(data['work']);prep.directory(str(parent));root=pathlib.Path(tempfile.mkdtemp(prefix='preflight-',dir=parent));identity=os.lstat(root)
    results=[];closed=False;clean=False
    try:
        prep.directory(str(root));roots={role:str(root/role) for role in ('state','runtime','source','build','fixture')}
        for path in roots.values():prep.mkdir(path)
        profile=data['profile'];original=base64.b64decode(data['probe']).decode()
        request=dict(version=1,user=pwd.getpwuid(1000).pw_name,home=home,roots=roots)
        frame=data['before'];path=root/'probe.sh'
        environment={'HOME':home,'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','WSL_INTEROP':os.environ.get('WSL_INTEROP','')}
        encode=lambda value:base64.b64encode(json.dumps(value,separators=(',',':')).encode()).decode()
        def run(case,expected='refused',proposal=request,before=frame,env=environment,policy=profile):
            source=original.replace("POLICY_WIRE = '__INSRC_WSL_PREFLIGHT_POLICY_V1__'",'POLICY_WIRE = '+repr(json.dumps(policy,separators=(',',':'))))
            assert source!=original
            path.write_text(source);path.chmod(0o600)
            output=str(root/('probe-output-'+str(uuid.uuid4())+'.json'))
            settings={'argv':['/bin/sh',str(path),'observe-v1','1000',encode(before),encode(proposal),data['contextPath']],'environment':env,'output':output}
            before_entries=os.listdir(roots['fixture'])
            wire,adopted=owner['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',WRAPPER,json.dumps(settings)],environment)
            receipt=json.loads(wire);assert receipt['output']==output and digest(output)==receipt['sha256']
            observed=json.loads(pathlib.Path(output).read_bytes());value=json.loads(observed['stdout']);unchanged=os.listdir(roots['fixture'])==before_entries
            assert unchanged
            if expected=='observed':assert observed['exitCode']==0 and value['phase']=='observed' and value['fixtureClosed'] is True and all(value['capabilities'].values())
            else:assert observed['exitCode']!=0 and value['phase']=='unavailable' and value['reason'] in (expected if isinstance(expected,list) else [expected]), (case,observed)
            results.append(dict(caseId=case,expected=expected,observed=value,exitCode=observed['exitCode'],diagnostic=observed['stderr'],fixtureUnchanged=unchanged,actorsClosed=True,kernelNoChildren=True,adoptedClosed=adopted,probeSha256=digest(path)))
        run('actual-version-qualified-host-linux-host','observed')
        run('forged-distro-hint-does-not-select-context','observed',env={**environment,'WSL_DISTRO_NAME':'forged-native-linux'})
        run('distro-hint-absent-still-observes-native-context','observed',env={k:v for k,v in environment.items() if k!='WSL_DISTRO_NAME'})
        run('missing-interop','interop-unavailable',env={k:v for k,v in environment.items() if k!='WSL_INTEROP'})
        run('wrong-linux-user','linux-user',proposal={**request,'user':'root'})
        run('wrong-linux-home','linux-user',proposal={**request,'home':'/root'})
        run('wrong-windows-owner','windows-context',before={**frame,'observation':{**frame['observation'],'windowsOwnerSid':'S-1-5-21-1-2-3-1001'}})
        registration=frame['observation']['registrationIdentity'].split(':');assert len(registration)==4 and registration[0]=='wsl-reg-v1'
        substituted=':'.join([registration[0],str(uuid.uuid4()),*registration[2:]]);assert substituted!=frame['observation']['registrationIdentity']
        run('substituted-registration','windows-context',before={**frame,'observation':{**frame['observation'],'registrationIdentity':substituted}})
        run('host-mounted-state-root',['foreign-filesystem','root-owner-or-mode'],proposal={**request,'roots':{**roots,'state':'/mnt/c/Users'}})
        alias=root/'alias';alias.symlink_to('/mnt/c')
        # A no-follow error is deliberately mapped by the fixed probe to native-unavailable.
        run('symlinked-state-ancestor','native-unavailable',proposal={**request,'roots':{**roots,'state':str(alias/'escape')}})
        run('wrong-context-image-digest','probe-image-drift',policy={**profile,'contextProbeSha256':'0'*64})
        run('unadmitted-kernel','profile-unrecognized',policy={**profile,'kernelRelease':'unknown-kernel'})
        actor=profile.get('sourceActorPath') or home+'/'+profile['sourceActorHomeRelative'];assert digest(actor)==profile['sourceActorSha256']
        seccomp=root/'seccomp.c';seccomp.write_text(SECCOMP.replace('ACTOR',json.dumps(actor)));seccomp.chmod(0o600);binary=root/'seccomp-actor'
        owner['build_owner'](['/usr/bin/cc','-O2','-std=c11','-o',str(binary),str(seccomp)],environment);binary.chmod(0o700)
        missing={k:v for k,v in profile.items() if k not in ('sourceActorHomeRelative','sourceActorPath','sourceActorSha256')}
        missing.update(sourceActorPath=str(binary),sourceActorSha256=digest(binary))
        control_output=str(root/('seccomp-control-'+str(uuid.uuid4())+'.json'))
        control_settings={'argv':[str(binary),'preflight'],'environment':environment,'output':control_output}
        control_wire,control_adopted=owner['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',WRAPPER,json.dumps(control_settings)],environment)
        control_receipt=json.loads(control_wire);assert control_receipt['output']==control_output and digest(control_output)==control_receipt['sha256']
        control=json.loads(pathlib.Path(control_output).read_bytes())
        assert control['exitCode']==3 and control['stdout']=='' and control['stderr']=='insrc t16 seccomp pidfd-open-denied\n', control
        control.update(actorsClosed=True,kernelNoChildren=True,adoptedClosed=control_adopted)
        run('real-pidfd-open-unavailable-in-owned-helper','probe-unavailable',policy=missing)
        prep.recheck();closed=True
        report={'version':1,'phase':'completed','qualification':False,'cases':results,'actorsClosed':True,'kernelNoChildren':True,'sourceActorSha256':digest(actor),'seccompSha256':digest(binary),'missingCapabilityControl':control,'fixture':str(root)}
        prep.close()
        current=os.lstat(root);assert (current.st_dev,current.st_ino,current.st_uid)==(identity.st_dev,identity.st_ino,1000)
        shutil.rmtree(root);clean=not root.exists();assert clean
        report['fixtureCleanupConfirmed']=True
        print(json.dumps(report,separators=(',',':')))
    finally:
        prep.close()
        if not (closed and clean):sys.stderr.write('private preflight fixture retained for investigation: '+str(root)+'\n')

if __name__=='__main__':main()
