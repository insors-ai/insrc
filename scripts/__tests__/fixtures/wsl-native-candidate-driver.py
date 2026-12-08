# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Developer fixture transfer/build, not a product entry or qualification grant.

The host SHA-pins this script and every input; the native S1 Python monitor is
separately checked against its authenticated package. No server token lives here.
"""
import hashlib, json, os, pathlib, pwd, runpy, signal, sys, time, uuid

def require(value, reason):
    if not value: raise RuntimeError(reason)

def digest(path):
    value=hashlib.sha256()
    with open(path,'rb') as file:
        for chunk in iter(lambda:file.read(65536),b''):value.update(chunk)
    return value.hexdigest()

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
        result=monitor['supervised']([config['node'],str(seed/'scripts/prepare-wsl-native-candidate.mjs'),str(seed),config['sourceCommit'],config['nodeArchive'],str(work)],environment)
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
            unavailable=evidence['inventory']['unavailable'],controllerRunId=evidence['controllerRunId'],buildRunId=evidence['buildRunId']),separators=(',',':')))
    finally:roots.close()

if __name__=='__main__':
    try:main()
    except BaseException as error:
        print(json.dumps(dict(phase='unavailable',error=str(error),scope='development-build-only')),flush=True);sys.exit(2)
