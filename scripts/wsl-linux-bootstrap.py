# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Fixed authenticated S1 preparation/monitor. Not a general command launcher.

The packager replaces the two markers with measured constants and the existing
preflight's strict parsing/path/mount primitives. Raw source refuses before IO.
The native owner supplies this image over its private stream after authentication.
"""
import io, selectors, tarfile, threading, time
# __INSRC_WSL_BOOTSTRAP_PRIMITIVES__
BOOTSTRAP_WIRE = '__INSRC_WSL_BOOTSTRAP_CONSTANTS__'
BOOTSTRAP_STARTED = time.monotonic()

def progress(stage):
    sys.stderr.write('insrc S1 Linux stage: '+stage+' '+str(round((time.monotonic()-BOOTSTRAP_STARTED)*1000))+'ms\n');sys.stderr.flush()

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')

def record(stream, maximum=65536):
    wire=stream.readline(maximum+2)
    require(0 < len(wire) <= maximum+1 and wire.endswith(b'\n'), 'protocol')
    value=parse(wire[:-1],maximum)
    require(canonical(value)==wire[:-1], 'protocol')
    return value

def emit(value):
    wire=canonical(value);require(len(wire)<=65536,'protocol')
    sys.stdout.buffer.write(wire+b'\n');sys.stdout.buffer.flush()

class Preparation:
    def __init__(self, uid, home, rows):
        self.uid=uid;self.home=home;self.rows=rows;self.roots=Roots();self.lock=None
        fd,view=self.roots.inspect('source',home,uid,rows)
        require(view['exists'] and view['existingPath']==home and os.fstat(fd).st_uid==uid,'home-context')
    def close(self): self.roots.close()
    def directory(self,path):
        fd,existing,exists=self.roots.directory(path,self.uid)
        require(exists and existing==path,'cache-missing')
        root_mount(self.rows,path,existing)
        st=os.fstat(fd);require(st.st_uid==self.uid and stat.S_IMODE(st.st_mode)==0o700,'cache-private')
        # Pin name and filesystem across every effect, not just the first walk.
        self.roots.inspect('fixture',path,self.uid,self.rows)
        return fd
    def recheck(self): self.roots.recheck(self.uid,mounts(read('/proc/self/mountinfo',1024*1024)))
    def mkdir(self,path):
        parent,name=path.rsplit('/',1);fd,_,_=self.roots.directory(parent,self.uid)
        self.recheck();os.mkdir(name,0o700,dir_fd=fd);os.fsync(fd)
        return self.directory(path)
    def bytes(self,path,maximum):
        parent,name=path.rsplit('/',1);fd,_,_=self.roots.directory(parent,self.uid)
        file=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC,dir_fd=fd)
        try:
            before=os.fstat(file);require(stat.S_ISREG(before.st_mode) and before.st_uid==self.uid and before.st_nlink==1 and stat.S_IMODE(before.st_mode) in (0o600,0o700) and before.st_size<=maximum,'cache-file')
            data=bytearray()
            while len(data)<=maximum:
                b=os.read(file,min(65536,maximum+1-len(data)))
                if not b:break
                data.extend(b)
            after=os.fstat(file);named=os.stat(name,dir_fd=fd,follow_symlinks=False)
            require(len(data)==before.st_size and len(data)<=maximum and (before.st_dev,before.st_ino,before.st_mtime_ns,before.st_ctime_ns,before.st_size)==(after.st_dev,after.st_ino,after.st_mtime_ns,after.st_ctime_ns,after.st_size) and (named.st_dev,named.st_ino)==(before.st_dev,before.st_ino),'cache-changed')
            self.recheck();return bytes(data)
        finally:os.close(file)
    def write(self,path,data,mode=0o600):
        parent,name=path.rsplit('/',1);fd,_,_=self.roots.directory(parent,self.uid)
        self.recheck();file=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,mode,dir_fd=fd)
        try:
            view=memoryview(data)
            while view:
                count=os.write(file,view);require(count>0,'cache-write');view=view[count:]
            os.fsync(file)
        finally:os.close(file)
        os.fsync(fd);self.recheck()
    def exists(self,path):
        # Only ENOENT is absence, never access/parse/type failure.
        try:os.lstat(path);return True
        except FileNotFoundError:return False
    def bounded(self,path,maximum):
        fd=self.directory(path);count=0
        with os.scandir(fd) as entries:
            for _ in entries:
                count+=1;require(count<=maximum,'cache-capacity')
    def cache(self):
        cache=self.home+'/.insrc-wsl-bootstrap-v1'
        registry=self.home+'/.insrc-wsl-bootstrap-v1.registry.json'
        receipt=self.home+'/.insrc-wsl-bootstrap-v1.ready.json'
        expected=dict(version=1,domain='wsl-s1-bootstrap-cache-v1',uid=self.uid,home=self.home,cache=cache)
        if self.exists(registry):
            require(parse(self.bytes(registry,4096))==expected and self.exists(receipt),'cache-recovery')
            fd=self.directory(cache);st=os.fstat(fd)
            require(parse(self.bytes(receipt,4096))==dict(expected,device=str(st.st_dev),inode=str(st.st_ino)),'cache-replaced')
        else:
            require(not self.exists(cache) and not self.exists(receipt),'cache-recovery')
            self.write(registry,canonical(expected)) # Durable intent BEFORE mkdir.
            fd=self.mkdir(cache)
            for name in ('objects','runtime-state','helpers','qualification','preflight','authorities'):
                self.mkdir(cache+'/'+name)
            self.write(cache+'/enrollment.lock',b'')
            self.write(cache+'/authorities/enrollment.lock',b'')
            st=os.fstat(fd);self.write(receipt,canonical(dict(expected,device=str(st.st_dev),inode=str(st.st_ino))))
        self.lock=os.open('enrollment.lock',os.O_RDWR|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd);self.roots.opened.append(self.lock)
        st=os.fstat(self.lock);require(stat.S_ISREG(st.st_mode) and st.st_uid==self.uid and st.st_nlink==1 and st.st_size==0 and stat.S_IMODE(st.st_mode)==0o600,'cache-lock')
        fcntl.flock(self.lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        require(set(os.listdir(fd)) in ({'objects','runtime-state','helpers','qualification','preflight','authorities','enrollment.lock'}, {'objects','runtime-state','helpers','qualification','preflight','authorities','enrollment.lock','node-v22.22.1-linux-x64.tar.gz'}),'cache-unknown')
        return cache
    def payload(self,cache,archive,manifest,digest):
        root=cache+'/objects/'+digest
        require(len(manifest['entries'])<=512 and manifest['version']==1 and manifest['rootMode']==0o700,'payload-manifest')
        paths={}
        for entry in manifest['entries']:
            require(entry['kind'] in ('file','directory') and entry['path'] not in paths and absolute('/'+entry['path']) and not entry['path'].startswith('/') and entry['mode'] in (0o600,0o700),'payload-entry')
            exact(entry,('kind','path','mode','size','digest') if entry['kind']=='file' else ('kind','path','mode'))
            paths[entry['path']]=entry
            if entry['kind']=='file':require(type(entry['size']) is int and 0<=entry['size']<=8388608 and re.fullmatch('[a-f0-9]{64}',entry['digest']),'payload-entry')
        for path in paths:
            parents=path.split('/')[:-1]
            for i in range(1,len(parents)+1):require(paths.get('/'.join(parents[:i]),{}).get('kind')=='directory','payload-parent')
        if not self.exists(root):
            self.bounded(cache+'/objects',32)
            stage=root+'.prepare';require(not self.exists(stage),'payload-recovery');self.mkdir(stage)
            # Never tarfile.extract: reject every unmeasured entry/type/link and
            # stream bounded bytes into exclusive, no-follow files.
            seen=set();total=0
            with tarfile.open(fileobj=io.BytesIO(archive),mode='r:gz') as tar:
                for member in tar:
                    name=member.name;require(name in paths and name not in seen and not member.pax_headers,'payload-archive');seen.add(name)
                    entry=paths[name];require(member.mode==entry['mode'],'payload-mode')
                    if entry['kind']=='directory':
                        require(member.isdir(),'payload-type');self.mkdir(stage+'/'+name)
                    else:
                        require(member.isfile() and member.size==entry['size'],'payload-type');total+=member.size;require(total<=16777216,'payload-capacity')
                        stream=tar.extractfile(member);data=stream.read(member.size+1);stream.close()
                        require(len(data)==member.size and hashlib.sha256(data).hexdigest()==entry['digest'],'payload-digest')
                        self.write(stage+'/'+name,data,entry['mode'])
            require(seen==set(paths),'payload-missing')
            # Drop stage pins before rename, then pin the published name.
            self.recheck();self.roots.close();self.roots=Roots()
            os.rename(stage,root);parent,_,_=self.roots.directory(cache+'/objects',self.uid);os.fsync(parent)
            # Keep the independently opened cache lock across pin replacement.
            # Its descriptor is re-opened only in cache(); do not silently lose
            # exclusion on publication (the caller retains an independent fd).
        self.directory(root)
        actual=set();total=0
        def check(directory,prefix=''):
            self.directory(directory)
            for name in os.listdir(directory):
                relative=(prefix+'/' if prefix else '')+name;require(relative in paths,'payload-extra');actual.add(relative);entry=paths[relative]
                path=directory+'/'+name;st=os.lstat(path);require(stat.S_IMODE(st.st_mode)==entry['mode'],'payload-mode')
                if entry['kind']=='directory':require(stat.S_ISDIR(st.st_mode),'payload-type');check(path,relative)
                else:require(hashlib.sha256(self.bytes(path,8388608)).hexdigest()==entry['digest'] and st.st_size==entry['size'],'payload-digest')
        check(root);require(actual==set(paths),'payload-missing');return root

def host_asset(value,expected,maximum):
    exact(value,('path','digest'));path=value['path']
    require(value['digest']==expected and absolute(path) and re.fullmatch(r'/mnt/[a-z]/[^\x00-\x1f]+',path),'native-asset')
    roots=Roots()
    try:
        parent,name=path.rsplit('/',1);fd,_,_=roots.directory(parent,os.getuid(),host_image=True)
        file=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC,dir_fd=fd)
        try:
            st=os.fstat(file);require(stat.S_ISREG(st.st_mode) and 0<st.st_size<=maximum,'native-asset')
            data=bytearray()
            while len(data)<=maximum:
                b=os.read(file,min(65536,maximum+1-len(data)))
                if not b:break
                data.extend(b)
            after=os.fstat(file)
            require(st.st_size==len(data) and (st.st_dev,st.st_ino,st.st_mtime_ns,st.st_ctime_ns)==(after.st_dev,after.st_ino,after.st_mtime_ns,after.st_ctime_ns) and hashlib.sha256(data).hexdigest()==expected,'native-asset-digest')
            return bytes(data)
        finally:os.close(file)
    finally:roots.close()

def supervised(command,environment,input_data=None,relay=False):
    # All argv originate in this authenticated image. Separate process group,
    # subreaper, pidfd and waitpid own descendants, including shell grandchildren.
    libc=ctypes.CDLL('libc.so.6',use_errno=True)
    # Retain zombies until this owner reaps them; inherited SIG_IGN would erase
    # the parent/child fence and permit numeric PID reuse during cleanup.
    signal.signal(signal.SIGCHLD,signal.SIG_DFL)
    require(libc.prctl(36,1,0,0,0)==0,'subreaper')
    parent=os.getpid()
    def child_setup():
        os.setsid()
        if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
    p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=environment,close_fds=True,preexec_fn=child_setup)
    pidfd=None;errors=bytearray();overflow=threading.Event()
    def drain():
        while True:
            data=p.stderr.read1(1024)
            if not data:break
            if len(errors)+len(data)>4096:overflow.set()
            else:
                errors.extend(data)
                try:sys.stderr.buffer.write(data);sys.stderr.buffer.flush()
                except OSError:overflow.set()
    thread=threading.Thread(target=drain,daemon=True);thread.start()
    try:
        pidfd=os.pidfd_open(p.pid)
        if input_data is not None:p.stdin.write(canonical(input_data)+b'\n');p.stdin.flush()
        if relay:
            for sequence in range(1,2049):
                header=record(p.stdout);exact(header,('version','domain','sequence','operation'))
                require(header['version']==1 and header['domain']=='wsl-s1-owner-request-v1' and header['sequence']==sequence and header['operation'] in ('observe','profile','trust','artifact','done'),'owner-protocol')
                value=record(p.stdout);require(not overflow.is_set(),'child-output-limit');emit(header);emit(value)
                if header['operation']=='done':p.stdin.close();break
                reply=record(sys.stdin.buffer)
                data=record(sys.stdin.buffer)
                exact(reply,('version','domain','sequence','operation','status'))
                require(reply['version']==1 and reply['domain']=='wsl-s1-owner-reply-v1' and reply['sequence']==sequence and reply['operation']==header['operation'] and reply['status'] in ('ok','unavailable'),'owner-protocol')
                p.stdin.write(canonical(reply)+b'\n'+canonical(data)+b'\n');p.stdin.flush()
            else:raise Refusal('owner-round-limit')
            require(p.stdout.read(1)==b'','child-output-extra');output=None
        else:
            p.stdin.close();output=p.stdout.read(4097);require(len(output)<=4096,'child-output-limit')
        require(p.wait()==0,'child-unavailable');thread.join(timeout=1);require(not thread.is_alive() and not overflow.is_set(),'child-output-limit')
        # ECHILD, rather than a guessed process-group enumeration, proves all
        # descendants have closed. Unexpected adopted children fail this run.
        try:
            adopted,status=os.waitpid(-1,os.WNOHANG)
            raise Refusal('child-descendant-unavailable')
        except ChildProcessError:pass
        return output
    finally:
        if p.poll() is None:
            try:os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError:pass
        p.wait(timeout=2)
        # Reap and kill only this subreaper's adopted children through pidfds.
        until=time.monotonic()+2
        while True:
            try:
                child,status=os.waitpid(-1,os.WNOHANG)
                if child:continue
            except ChildProcessError:break
            with open('/proc/self/task/%s/children'%os.getpid(),'r') as children:child_names=children.read(65537)
            require(len(child_names)<=65536,'child-closure-unavailable')
            for name in child_names.split():
                try:
                    fd=os.pidfd_open(int(name))
                    try:
                        # The private children list is discovery, not signal
                        # authority. P_PIDFD must confirm this is still our
                        # child without reaping it before signaling the pidfd.
                        os.waitid(os.P_PIDFD,fd,os.WEXITED|os.WNOHANG|os.WNOWAIT)
                        signal.pidfd_send_signal(fd,signal.SIGKILL)
                    finally:os.close(fd)
                except ProcessLookupError:pass
            require(time.monotonic()<until,'child-closure-unavailable');time.sleep(.01)
        if pidfd is not None:os.close(pidfd)
        for stream in (p.stdin,p.stdout,p.stderr):
            if stream and not stream.closed:stream.close()

def main():
    require(not BOOTSTRAP_WIRE.startswith('__'),'bootstrap-unprepared')
    constants=parse(base64.b64decode(BOOTSTRAP_WIRE),65536)
    launch=record(sys.stdin.buffer);exact(launch,('version','domain','request','assets','artifact','budgetMs'))
    require(launch['version']==1 and launch['domain']=='wsl-s1-native-launch-v1' and type(launch['budgetMs']) is int and 0<launch['budgetMs']<=120000,'native-launch')
    def expired(_signum,_frame):raise Refusal('bootstrap-timeout')
    signal.signal(signal.SIGALRM,expired);signal.setitimer(signal.ITIMER_REAL,launch['budgetMs']/1000)
    signal.signal(signal.SIGTERM,expired);signal.signal(signal.SIGHUP,expired)
    request=launch['request'];exact(request,('version','operation','intent','envelope'))
    require(request['version']==1 and request['operation'] in ('observe','enroll','verify','qualify') and isinstance(request['envelope'],str) and 0<len(request['envelope'].encode())<=32768,'request')
    intent=request['intent'];exact(intent,('version','enrollmentId','selection','bootstrapArtifactDigest','installationPurpose'))
    selected=intent['selection'];user=pwd.getpwuid(os.getuid());profile=constants['policy']['linuxProfile']
    exact(selected,('version','profileId','generation','windowsOwnerSid','distributionName','registrationIdentity','linuxUser','linuxUid','linuxHome','filesystemPolicy'))
    require(intent['version']==1 and intent['installationPurpose'] in ('production','qualification') and str(uuid.UUID(intent['enrollmentId']))==intent['enrollmentId'] and re.fullmatch('[a-f0-9]{64}',intent['bootstrapArtifactDigest']),'intent')
    require(request['operation']!='qualify' or intent['installationPurpose']=='qualification','purpose')
    require(os.getuid()>0 and os.getuid()==os.geteuid()==selected['linuxUid'] and user.pw_name==selected['linuxUser'] and user.pw_dir==selected['linuxHome'] and absolute(user.pw_dir),'user')
    require(os.getgid()==os.getegid()==user.pw_gid and user.pw_gid>0,'user-group')
    require(platform.machine()=='x86_64' and platform.release()==profile['kernelRelease'] and platform.version()==profile['kernelVersion'] and platform.release().endswith('microsoft-standard-WSL2') and os.confstr('CS_GNU_LIBC_VERSION')=='glibc '+profile['glibcVersion'],'linux-profile')
    release_values={}
    for line in read('/etc/os-release').splitlines():
        if not line or line.startswith('#'):continue
        key,sep,value=line.partition('=');require(sep and key not in release_values,'distribution-release');release_values[key]=value.strip('"')
    distribution=release_values.get('ID','')+':'+release_values.get('VERSION_ID','')+':'+release_values.get('PRETTY_NAME','')
    require(distribution==profile['distributionRelease'],'distribution-release')
    progress('context-checked')
    exact(launch['assets'],('wsl-linux-bootstrap.tar.gz','node-v22.22.1-linux-x64.tar.gz','wsl-linux-files.v1.json'))
    assets={name:host_asset(launch['assets'][name],constants['digests'][name],167772160 if name.startswith('node-') else 8388608 if name.endswith('.gz') else 65536) for name in launch['assets']}
    progress('assets-checked')
    manifest=parse(assets['wsl-linux-files.v1.json'],65536);require(canonical(manifest)==assets['wsl-linux-files.v1.json'],'manifest-canonical')
    prep=Preparation(user.pw_uid,user.pw_dir,mounts(read('/proc/self/mountinfo',1024*1024)))
    held_lock=None
    try:
        cache=prep.cache();held_lock=os.dup(prep.lock)
        progress('cache-pinned')
        payload=prep.payload(cache,assets['wsl-linux-bootstrap.tar.gz'],manifest,constants['digests']['wsl-linux-bootstrap.tar.gz'])
        progress('payload-checked')
        # payload publication refreshes pins, but held_lock keeps cache exclusion.
        def recheck_cache():
            fd=prep.directory(cache);st=os.fstat(fd)
            receipt=parse(prep.bytes(user.pw_dir+'/.insrc-wsl-bootstrap-v1.ready.json',4096))
            require(receipt.get('device')==str(st.st_dev) and receipt.get('inode')==str(st.st_ino),'cache-replaced')
            lock=os.fstat(held_lock);named=os.stat(cache+'/enrollment.lock',follow_symlinks=False)
            require((lock.st_dev,lock.st_ino)==(named.st_dev,named.st_ino),'cache-lock-changed')
        recheck_cache()
        actor=cache+'/helpers/'+constants['policy']['sourceActorSha256']
        if not prep.exists(actor):
            prep.bounded(cache+'/helpers',32);prep.mkdir(actor)
            prep.write(actor+'/insrc-source-actor',prep.bytes(payload+'/out/bin/insrc-source-actor',8388608),0o700)
        require(hashlib.sha256(prep.bytes(actor+'/insrc-source-actor',8388608)).hexdigest()==constants['policy']['sourceActorSha256'],'helper-digest')
        node_archive=cache+'/node-v22.22.1-linux-x64.tar.gz'
        if not prep.exists(node_archive):prep.write(node_archive,assets['node-v22.22.1-linux-x64.tar.gz'])
        require(hashlib.sha256(prep.bytes(node_archive,167772160)).hexdigest()==constants['digests']['node-v22.22.1-linux-x64.tar.gz'],'node-archive')
        environment={'HOME':user.pw_dir,'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'C.UTF-8','WSL_INTEROP':os.environ.get('WSL_INTEROP','')}
        # Existing exact offline provisioner verifies a fresh pinned extraction
        # against cached Node/npm before any environment-tool code is executed.
        result=supervised(['/bin/bash',payload+'/scripts/provision-node-runtime.sh',cache+'/runtime-state',node_archive],environment)
        progress('runtime-checked')
        runtime=cache+'/runtime-state/runtimes/node-v22.22.1-linux-x64/'+constants['digests']['node-v22.22.1-linux-x64.tar.gz']+'/distribution'
        require(result==runtime.encode()+b'\n','runtime-path')
        work=cache+('/qualification/' if intent['installationPurpose']=='qualification' else '/preflight/')+intent['enrollmentId']
        if not prep.exists(work):
            prep.bounded(work.rsplit('/',1)[0],128);prep.mkdir(work)
            prep.write(work+'/intent.json',canonical(intent))
            prep.mkdir(work+'/source');prep.mkdir(work+'/build');prep.mkdir(work+'/fixture')
        require(parse(prep.bytes(work+'/intent.json',65536))==intent,'work-recovery')
        for name in ('source','build','fixture'):prep.directory(work+'/'+name)
        prep.recheck();recheck_cache()
        startup=dict(version=1,domain='wsl-s1-linux-launch-v1',request=request,artifact=launch['artifact'],runtimeInventoryDigest=hashlib.sha256(prep.bytes(runtime.rsplit('/',1)[0]+'/inventory.json',8388608)).hexdigest())
        environment['PATH']=runtime+'/bin:/usr/bin:/bin:/usr/sbin:/sbin'
        progress('owner-starting')
        supervised([runtime+'/bin/node',payload+'/out/bin/insrc-wsl-environment.js'],environment,startup,True)
        prep.recheck();recheck_cache()
        emit(dict(version=1,domain='wsl-s1-linux-closed-v1',enrollmentId=intent['enrollmentId'],nodeExitCode=0,actorsClosed=True))
    finally:
        prep.close()
        if held_lock is not None:os.close(held_lock)

if __name__=='__main__':
    try:main()
    except BaseException as error:
        # No public success or closure receipt on preparation/protocol failure.
        reason=error.reason if isinstance(error,Refusal) else type(error).__name__
        sys.stderr.write('insrc fixed Linux bootstrap unavailable: '+reason+'\n');sys.exit(2)
