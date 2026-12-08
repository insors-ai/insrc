# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Developer fixture transfer/build, not a product entry or qualification grant.

The host SHA-pins this script and every input; the native S1 Python monitor is
separately checked against its authenticated package. No server token lives here.
"""
import ctypes, hashlib, json, os, pathlib, pwd, runpy, selectors, signal, subprocess, sys, time, uuid

def require(value, reason):
    if not value: raise RuntimeError(reason)

def digest(path):
    value=hashlib.sha256()
    with open(path,'rb') as file:
        for chunk in iter(lambda:file.read(65536),b''):value.update(chunk)
    return value.hexdigest()

def build_owner(command, environment):
    """Fixed build-role child tree, distinct from the bootstrap-only monitor.

    Compilers/npm may leave naturally exited helpers for their subreaper. Record
    and reap those exits, require zero statuses and actual ECHILD. A live helper
    that outlasts the closure budget refuses; forced cleanup never means success.
    No external process discovery is a signal capability.
    """
    signal.signal(signal.SIGCHLD,signal.SIG_DFL)
    libc=ctypes.CDLL('libc.so.6',use_errno=True);require(libc.prctl(36,1,0,0,0)==0,'build subreaper')
    parent=os.getpid()
    def setup():
        os.setsid()
        if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
    child=subprocess.Popen(command,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=environment,close_fds=True,preexec_fn=setup)
    selector=selectors.DefaultSelector();pidfd=None;output=[bytearray(),bytearray()];adopted=[]
    try:
        pidfd=os.pidfd_open(child.pid)
        for index,stream in enumerate((child.stdout,child.stderr)):
            os.set_blocking(stream.fileno(),False);selector.register(stream,selectors.EVENT_READ,index)
        while selector.get_map():
            for key,_ in selector.select(.1):
                data=os.read(key.fd,1024)
                if not data:selector.unregister(key.fileobj);continue
                output[key.data].extend(data);require(len(output[key.data])<=4096,'build output bound')
        require(child.wait()==0,'build child failed: '+output[1].decode(errors='replace'))
        until=time.monotonic()+5
        while True:
            try:pid,status=os.waitpid(-1,os.WNOHANG)
            except ChildProcessError:break
            if pid:
                adopted.append(dict(pid=pid,exitCode=os.waitstatus_to_exitcode(status)))
                continue
            require(time.monotonic()<until,'build live descendant unavailable');time.sleep(.01)
        require(all(p['exitCode']==0 for p in adopted),'build nonzero adopted descendant: '+json.dumps(adopted))
        return bytes(output[0]),adopted
    finally:
        if child.poll() is None:
            try:os.killpg(child.pid,signal.SIGKILL)
            except ProcessLookupError:pass
        child.wait(timeout=2)
        until=time.monotonic()+2
        while True:
            try:
                pid,status=os.waitpid(-1,os.WNOHANG)
                if pid:continue
            except ChildProcessError:break
            names=pathlib.Path('/proc/self/task/'+str(os.getpid())+'/children').read_text()
            require(len(names)<=65536,'build child closure bound')
            for name in names.split():
                try:
                    fd=os.pidfd_open(int(name))
                    try:
                        os.waitid(os.P_PIDFD,fd,os.WEXITED|os.WNOHANG|os.WNOWAIT)
                        signal.pidfd_send_signal(fd,signal.SIGKILL)
                    finally:os.close(fd)
                except ProcessLookupError:pass
            require(time.monotonic()<until,'build cleanup unavailable');time.sleep(.01)
        if pidfd is not None:os.close(pidfd)
        selector.close();child.stdout.close();child.stderr.close()

def main():
    config=json.load(sys.stdin);os.umask(0o077)
    require(set(config)=={'qualificationWork','monitor','monitorSha256','parts','baseSha256','delta','deltaSha256','sourceCommit','node','nodeSha256','nodeArchive'},'fixture configuration')
    user=pwd.getpwuid(os.getuid());work=pathlib.Path(config['qualificationWork'])
    require(os.getuid()==os.geteuid()==1000 and work.parent==pathlib.Path(user.pw_dir)/'.insrc-wsl-bootstrap-v1/qualification','fixture current user/root')
    intent=json.loads((work/'intent.json').read_text())
    require(intent['installationPurpose']=='qualification' and intent['enrollmentId']==work.name and intent['selection']['linuxUid']==os.getuid(),'fixture intent')
    require(digest(config['monitor'])==config['monitorSha256'] and digest(config['node'])==config['nodeSha256'],'authenticated fixed monitor/runtime')
    monitor=runpy.run_path(config['monitor'],run_name='fixture')
    roots=monitor['Roots']();rows=monitor['mounts'](monitor['read']('/proc/self/mountinfo',1024*1024))
    roots.inspect('fixture',str(work),os.getuid(),rows)
    destination=work/'fixture'/('t10-source-'+str(uuid.uuid4()));os.mkdir(destination,0o700);roots.inspect('fixture',str(destination),os.getuid(),rows)
    environment={'HOME':user.pw_dir,'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'C.UTF-8','GIT_CONFIG_GLOBAL':'/dev/null','GIT_CONFIG_NOSYSTEM':'1','GIT_ALLOW_PROTOCOL':'file','GIT_TERMINAL_PROMPT':'0'}
    def expire(_signal,_frame):raise RuntimeError('fixture build deadline')
    signal.signal(signal.SIGALRM,expire);signal.signal(signal.SIGTERM,expire);signal.signal(signal.SIGHUP,expire);signal.alarm(5400)
    status=destination/'status.json'
    def phase(name):
        roots.recheck(os.getuid(),monitor['mounts'](monitor['read']('/proc/self/mountinfo',1024*1024)));status.write_text(json.dumps(dict(phase=name,atMs=round(time.time()*1000))))
    try:
        phase('transfer')
        bundle=destination/'base.bundle'
        with bundle.open('xb') as output:
            for part in config['parts']:
                require(set(part)=={'path','sha256'} and digest(part['path'])==part['sha256'],'source transfer digest')
                with open(part['path'],'rb') as source:
                    for chunk in iter(lambda:source.read(65536),b''):output.write(chunk)
            output.flush();os.fsync(output.fileno())
        require(digest(bundle)==config['baseSha256'] and digest(config['delta'])==config['deltaSha256'],'source bundle digest')
        seed=destination/'source'
        phase('clone')
        monitor['supervised'](['/usr/bin/git','-c','core.hooksPath=/dev/null','clone','--quiet','--no-hardlinks','--',str(bundle),str(seed)],environment)
        monitor['supervised'](['/usr/bin/git','-C',str(seed),'-c','core.hooksPath=/dev/null','fetch','--quiet',config['delta'],'HEAD'],environment)
        monitor['supervised'](['/usr/bin/git','-C',str(seed),'-c','core.hooksPath=/dev/null','checkout','--quiet','--detach',config['sourceCommit']],environment)
        phase('build')
        result,adopted=build_owner([config['node'],str(seed/'scripts/prepare-wsl-native-candidate.mjs'),str(seed),config['sourceCommit'],config['nodeArchive'],str(work)],environment)
        receipt=json.loads(result)
        require(receipt['qualification'] is False and digest(receipt['output'])==receipt['sha256'],'candidate receipt')
        evidence=json.loads(pathlib.Path(receipt['output']).read_text())
        require(evidence['sourceCommit']==config['sourceCommit'] and evidence['cleanup']['confirmedClosed'] is True,'candidate source/build evidence')
        phase('completed')
        # Small result only; full machine-readable inventory and logs stay in
        # the owned Linux fixture, outside the candidate's measured source tree.
        print(json.dumps(dict(phase='completed',scope='development-build-only',actorsClosed=True,receipt=receipt,
            sourceCommit=config['sourceCommit'],fixture=str(destination),candidateWork=evidence['work'],
            nativeCount=len(evidence['inventory']['natives']),packageCount=len(evidence['inventory']['packages']),
            unavailable=evidence['inventory']['unavailable'],controllerRunId=evidence['controllerRunId'],buildRunId=evidence['buildRunId'],adoptedClosed=adopted),separators=(',',':')))
    finally:roots.close()

if __name__=='__main__':
    try:main()
    except BaseException as error:
        print(json.dumps(dict(phase='unavailable',error=str(error),scope='development-build-only')),flush=True);sys.exit(2)
