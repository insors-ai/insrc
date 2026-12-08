#!/bin/sh
# Copyright (c) Procix Software India. Licensed under the MIT License.
# Fixed authenticated bootstrap only. No Node, application imports, user stores,
# package installation, mount changes, daemon controls, pressure or user cleanup.
# Packaging freezes the exact policy into these authenticated script bytes.
# Ambient hints are observations, never permission; kernel/proc checks survive
# this environment reset. Python -I -S excludes user modules/site/startup hooks.
exec /usr/bin/env -i PATH=/usr/bin:/bin WSL_INTEROP="${WSL_INTEROP-}" INSRC_OBSERVED_DISTRO_HINT="${WSL_DISTRO_NAME-}" /usr/bin/python3 -I -S -B - "$@" <<'INSRC_WSL_PYTHON'
import base64, ctypes, errno, fcntl, hashlib, json, os, platform, pwd, re, secrets, signal, socket, stat, struct, subprocess, sys, time, uuid

# A build-time authenticated policy, never an env-selected permission or caller
# "admitted" flag. Unprepared source bytes explicitly remain unavailable.
POLICY_WIRE = '__INSRC_WSL_PREFLIGHT_POLICY_V1__'
ROLES = ('state', 'runtime', 'source', 'build', 'fixture')
CAPABILITIES = ('socket', 'peerCredentials', 'peerPidfd', 'flock', 'rename', 'fileFsync', 'directoryFsync', 'noFollow', 'pidfd', 'signalZero', 'subreaper')
class Refusal(Exception):
    def __init__(self, reason): self.reason = reason

def require(ok, reason):
    if not ok: raise Refusal(reason)

def unique(pairs):
    result = {}
    for k, v in pairs:
        require(k not in result, 'protocol')
        result[k] = v
    return result

def parse(data, maximum=32768):
    require(isinstance(data, bytes) and 0 < len(data) <= maximum and not data.startswith(b'\xef\xbb\xbf'), 'protocol')
    value = json.loads(data.decode('utf-8', 'strict'), object_pairs_hook=unique, parse_constant=lambda _: (_ for _ in ()).throw(Refusal('protocol')))
    def check(v, depth=0):
        require(depth < 24, 'protocol')
        if isinstance(v, str): require(not any(0xd800 <= ord(c) <= 0xdfff for c in v), 'protocol')
        elif isinstance(v, bool) or v is None: pass
        elif isinstance(v, (int, float)): require(isinstance(v, int) and abs(v) <= 9007199254740991, 'protocol')
        elif isinstance(v, list):
            for x in v: check(x, depth+1)
        elif isinstance(v, dict):
            for k, x in v.items(): check(k, depth+1); check(x, depth+1)
        else: raise Refusal('protocol')
    check(value)
    return value

def b64(s, maximum=32768):
    require(isinstance(s, str) and 0 < len(s) <= ((maximum+2)//3)*4, 'protocol')
    v = base64.b64decode(s, validate=True)
    require(len(v) <= maximum and base64.b64encode(v).decode('ascii') == s, 'protocol')
    return v

def exact(v, keys): require(isinstance(v, dict) and set(v) == set(keys), 'protocol')

def read(path, maximum=4096):
    with open(path, 'rb') as f: value=f.read(maximum+1)
    require(0 < len(value) <= maximum, 'observation-limit')
    return value.decode('utf-8', 'strict').rstrip('\n')

def presence(kernel, proc_release, proc_version, distro_hint='', interop_hint=''):
    if any(isinstance(v, str) and re.search(r'microsoft|\bwsl\b', v, re.I) for v in (kernel, proc_release, proc_version)): return 'wsl'
    if distro_hint or interop_hint: return 'suspected'
    if not all(isinstance(v, str) and 0 < len(v) <= 4096 for v in (kernel, proc_release, proc_version)): return 'unavailable'
    return 'native-linux'

def absolute(path):
    return isinstance(path, str) and path.startswith('/') and not path.endswith('/') and '//' not in path and all(p not in ('.','..') for p in path.split('/')) and len(path.encode('utf-8')) <= 4096 and not re.search(r'[\x00-\x1f\x7f]', path)

def mount_unescape(s):
    require(not re.search(r'\\(?!040|011|012|134)', s), 'mount-format')
    return re.sub(r'\\(040|011|012|134)', lambda m: chr(int(m[1],8)), s)

def mounts(text):
    require(0 < len(text.encode('utf-8')) <= 1024*1024, 'mount-limit')
    result=[]; ids=set()
    for line in text.splitlines():
        sides=line.split(' - '); require(len(sides)==2, 'mount-format')
        a,b=sides[0].split(' '),sides[1].split(' ')
        require(len(a)>=6 and len(b)==3 and re.fullmatch(r'[1-9][0-9]*', a[0]) and a[0] not in ids and re.fullmatch(r'[0-9]+:[0-9]+',a[2]), 'mount-format')
        ids.add(a[0]); target=mount_unescape(a[4]); root=mount_unescape(a[3])
        require(target=='/' or absolute(target), 'mount-format'); require(root=='/' or absolute(root), 'mount-format')
        result.append(dict(id=a[0],device=a[2],root=root,target=target,options=a[5].split(','),fs=b[0],source=mount_unescape(b[1]),superOptions=b[2].split(',')))
        require(len(result)<=4096, 'mount-limit')
    return result

def root_mount(rows, path, existing):
    ancestors=[m for m in rows if m['target']=='/' or existing==m['target'] or existing.startswith(m['target']+'/')]
    require(ancestors, 'mount-unavailable'); longest=max(len(m['target']) for m in ancestors)
    selected=[m for m in ancestors if len(m['target'])==longest]; require(len(selected)==1, 'mount-alias')
    m=selected[0]
    # V1 supports the selected distro's ext4 root, not aliases of a different
    # filesystem, host mounts, or unqualified additional volumes.
    require(m['fs']=='ext4' and m['target']=='/' and m['root']=='/' and 'rw' in m['options'] and 'ro' not in m['options'], 'foreign-filesystem')
    require(not any(n['target']==path or n['target'].startswith(path+'/') for n in rows if n['id']!=m['id']), 'nested-mount')
    return m

class Roots:
    def __init__(self): self.opened=[]; self.views=[]
    def close(self):
        for fd in reversed(self.opened): os.close(fd)
        self.opened=[]
    def directory(self, path, uid, allow_missing=False, host_image=False):
        require(absolute(path), 'root-path')
        fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY|os.O_CLOEXEC); self.opened.append(fd); current=''
        for part in path.split('/')[1:]:
            current += '/'+part
            try: nextfd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd)
            except FileNotFoundError:
                require(allow_missing and current != '/'+path.split('/')[1], 'root-missing')
                return fd, current.rsplit('/',1)[0] or '/', False
            st=os.fstat(nextfd); self.opened.append(nextfd)
            require(host_image or (st.st_uid in (0,uid) and not st.st_mode & 0o022), 'root-owner-or-mode')
            fd=nextfd
        return fd,path,True
    def inspect(self, role, path, uid, rows):
        fd,existing,exists=self.directory(path,uid,role!='fixture'); m=root_mount(rows,path,existing)
        require(existing!='/', 'root-missing'); st=os.fstat(fd)
        require('%s:%s'%(os.major(st.st_dev),os.minor(st.st_dev))==m['device'], 'mount-device')
        info=read('/proc/self/fdinfo/'+str(fd)); match=re.search(r'^mnt_id:\s*([0-9]+)$',info,re.M)
        require(match and match[1]==m['id'], 'mount-replaced')
        # Native descriptor checks; no raw block reads, elevated helper or UUID guess.
        libc=ctypes.CDLL('libc.so.6',use_errno=True); fs=ctypes.create_string_buffer(256)
        require(libc.fstatfs(fd,ctypes.byref(fs))==0 and struct.unpack_from('l',fs.raw)[0]==0xef53,'foreign-filesystem')
        buffer=bytearray(struct.pack('II',16,0)+bytes(16)); fcntl.ioctl(fd,0x8008662c,buffer,True)
        require(struct.unpack_from('II',buffer)==(16,0) and any(buffer[8:24]),'filesystem-uuid')
        fsuuid=str(uuid.UUID(bytes=bytes(buffer[8:24])))
        if role=='fixture': require(exists and st.st_uid==uid and stat.S_IMODE(st.st_mode)==0o700,'fixture-private')
        view=dict(role=role,path=path,existingPath=existing,exists=exists,device=str(st.st_dev),inode=str(st.st_ino),mountId=m['id'],filesystemType='ext4',filesystemUuid=fsuuid,mountTarget=m['target'],mountRoot=m['root'],options=sorted(set(m['options'])))
        self.views.append((fd,st,view)); return fd,view
    def recheck(self, uid, rows):
        for fd,before,view in self.views:
            fresh=Roots()
            try:
                other,v=fresh.inspect(view['role'],view['path'],uid,rows)
                now=os.fstat(fd)
                require(v==view and (now.st_dev,now.st_ino,now.st_uid,now.st_gid,now.st_mode)==(before.st_dev,before.st_ino,before.st_uid,before.st_gid,before.st_mode),'root-changed')
            finally: fresh.close()

def digest_image(path, expected, roots, uid, host_image=False):
    require(absolute(path) and isinstance(expected,str) and re.fullmatch(r'[a-f0-9]{64}',expected),'probe-unqualified')
    parent,name=path.rsplit('/',1); directory,_,_=roots.directory(parent,uid,host_image=host_image)
    fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=directory); roots.opened.append(fd); before=os.fstat(fd)
    require(stat.S_ISREG(before.st_mode) and (host_image or (before.st_uid in (0,uid) and not before.st_mode&0o022)) and before.st_nlink==1 and 0<before.st_size<=16777216,'probe-image')
    h=hashlib.sha256()
    while True:
        b=os.read(fd,65536)
        if not b: break
        h.update(b)
    after=os.fstat(fd)
    require((after.st_dev,after.st_ino,after.st_mode,after.st_uid,after.st_gid,after.st_nlink,after.st_size,after.st_mtime_ns,after.st_ctime_ns)==(before.st_dev,before.st_ino,before.st_mode,before.st_uid,before.st_gid,before.st_nlink,before.st_size,before.st_mtime_ns,before.st_ctime_ns) and h.hexdigest()==expected,'probe-image-drift')
    return fd

def child(command, maximum=16384, inherited=()):
    # Only fixed measured images and fixed operations reach here. No arbitrary
    # executable/command is accepted from request JSON.
    p=subprocess.Popen(command,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env={'WSL_INTEROP':os.environ.get('WSL_INTEROP','')},close_fds=True,pass_fds=inherited)
    try:
        # Poll/read bounds cover runaway output as well as time. No unbounded
        # communicate() accumulation or success before exact child closure.
        import selectors
        chunks=[bytearray(),bytearray()]; selector=selectors.DefaultSelector()
        for i,s in enumerate((p.stdout,p.stderr)): os.set_blocking(s.fileno(),False); selector.register(s,selectors.EVENT_READ,i)
        end=time.monotonic()+13
        while selector.get_map():
            require(time.monotonic()<end,'probe-timeout')
            for key,_ in selector.select(min(.1,max(0,end-time.monotonic()))):
                b=os.read(key.fd,1024)
                if not b: selector.unregister(key.fileobj)
                else:
                    chunks[key.data].extend(b);require(len(chunks[key.data]) <= (maximum if key.data==0 else 4096),'probe-output-limit')
        code=p.wait(timeout=max(.001,end-time.monotonic()))
        if code!=0 and chunks[1]:sys.stderr.write('insrc context diagnostic-base64 '+base64.b64encode(bytes(chunks[1][:1024])).decode()+'\n')
        require(code==0,'probe-unavailable')
        return bytes(chunks[0])
    finally:
        if p.poll() is None: p.kill()
        p.wait(timeout=2)
        if p.stdout: p.stdout.close()
        if p.stderr: p.stderr.close()
        if 'selector' in locals(): selector.close()

def interop(policy, request, before, uid, roots, context_image):
    # A fresh Windows helper observes token/registration/backing independently
    # and bounces through the fixed system WSL image into the explicit distro
    # and account. Kernel namespace/root identity, not WSL_* hints, binds it to
    # this Linux process. The nonce prevents replay of an earlier bounce.
    require(read('/proc/sys/fs/binfmt_misc/WSLInterop').splitlines()[0]=='enabled','interop-unavailable')
    hint=os.environ.get('WSL_INTEROP',''); require(absolute(hint),'interop-unavailable')
    require(stat.S_ISSOCK(os.lstat(hint).st_mode),'interop-unavailable')
    require(re.fullmatch(r'/mnt/[a-z]/[^\x00-\x1f]+/context-probe\.exe',context_image),'interop-image-path')
    # Host code resides on host storage, whose retained Windows no-follow/ACL
    # owner is the authenticated bootstrap. DrvFS permission synthesis is not
    # the Linux storage policy. Its exact immutable digest is independently pinned.
    digest_image(context_image,policy['contextProbeSha256'],roots,uid,host_image=True)
    nonce=secrets.token_hex(32)
    args=[context_image,'context-v1',base64.b64encode(before['distributionName'].encode()).decode(),base64.b64encode(request['user'].encode()).decode(),str(uid),nonce]
    observed=parse(child(args))
    exact(observed,('version','phase','hostBuild','hostArch','wslVersion','wslExecutableVersion','windowsBase64','linuxBase64'))
    require(observed['version']==1 and observed['phase']=='context' and observed['hostArch']=='x64','interop-context')
    windows=parse(b64(observed['windowsBase64']))
    require(windows==before,'windows-context')
    linux=parse(b64(observed['linuxBase64']))
    exact(linux,('nonce','uid','euid','gid','egid','user','home','device','inode','mountNamespace','bootId'))
    st=os.stat('/')
    actual=dict(nonce=nonce,uid=os.getuid(),euid=os.geteuid(),gid=os.getgid(),egid=os.getegid(),user=request['user'],home=request['home'],device=str(st.st_dev),inode=str(st.st_ino),mountNamespace=os.readlink('/proc/self/ns/mnt'),bootId=read('/proc/sys/kernel/random/boot_id'))
    require(linux==actual,'linux-context')
    return observed

def capabilities(parent, path):
    name='.insrc-observe-'+secrets.token_hex(16); created=False; fd=None; entries={}; sockets=[]; opened=[]
    try:
        os.mkdir(name,0o700,dir_fd=parent);created=True;fd=os.open(name,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
        pin=os.fstat(fd);require(pin.st_uid==os.getuid() and stat.S_IMODE(pin.st_mode)==0o700,'fixture-private')
        # Pathname Unix socket, actual connect/accept and kernel peer credentials.
        endpoint='/proc/self/fd/%s/%s/s'%(parent,name);require(len(endpoint.encode())<104,'fixture-socket-path')
        server=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);sockets.append(server);server.settimeout(1);server.bind(endpoint);entries['s']=os.stat('s',dir_fd=fd,follow_symlinks=False);server.listen(1)
        client=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);sockets.append(client);client.settimeout(1);client.connect(endpoint)
        peer,_=server.accept();sockets.append(peer)
        for channel in (client,peer):require(struct.unpack('3i',channel.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))==(os.getpid(),os.getuid(),os.getgid()),'peer-credentials')
        # Linux ownership control reuses SO_PEERPIDFD as well as numeric peer
        # credentials. Observe only a capability for this already-connected peer.
        peerfd=struct.unpack('i',peer.getsockopt(socket.SOL_SOCKET,77,4))[0]
        require(peerfd>=0,'peer-pidfd')
        try:
            peerinfo=read('/proc/self/fdinfo/'+str(peerfd))
            require(re.search(r'^Pid:\s*'+str(os.getpid())+r'$',peerinfo,re.M),'peer-pidfd')
        finally:os.close(peerfd)
        a=os.open('a',os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600,dir_fd=fd);opened.append(a);entries['a']=os.fstat(a)
        b=os.open('a',os.O_RDWR|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd);opened.append(b)
        fcntl.flock(a,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try: fcntl.flock(b,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: pass
        else: raise Refusal('flock-exclusion')
        fcntl.flock(a,fcntl.LOCK_UN);fcntl.flock(b,fcntl.LOCK_EX|fcntl.LOCK_NB);fcntl.flock(b,fcntl.LOCK_UN)
        require(os.write(a,b'insrc isolated capability fixture\n')==len(b'insrc isolated capability fixture\n'),'fixture-write');os.fsync(a)
        inode=os.fstat(a).st_ino;os.rename('a','b',src_dir_fd=fd,dst_dir_fd=fd);entries['b']=entries.pop('a');os.fsync(fd)
        require(os.stat('b',dir_fd=fd,follow_symlinks=False).st_ino==inode,'rename-identity')
        os.symlink('b','link',dir_fd=fd);entries['link']=os.stat('link',dir_fd=fd,follow_symlinks=False)
        try:
            escaped=os.open('link',os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd);os.close(escaped)
        except OSError as e:require(e.errno==errno.ELOOP,'no-follow')
        else:raise Refusal('no-follow')
        return {k:True for k in ('socket','peerCredentials','peerPidfd','flock','rename','fileFsync','directoryFsync','noFollow')}
    finally:
        for s in sockets:s.close()
        for f in opened:os.close(f)
        if fd is not None:
            require(os.fstat(fd).st_ino==pin.st_ino,'fixture-changed')
            for entry,owned in entries.items():
                actual=os.stat(entry,dir_fd=fd,follow_symlinks=False)
                require((actual.st_dev,actual.st_ino,stat.S_IFMT(actual.st_mode))==(owned.st_dev,owned.st_ino,stat.S_IFMT(owned.st_mode)),'fixture-changed')
                os.unlink(entry,dir_fd=fd)
            os.fsync(fd);os.close(fd)
        if created:
            actual=os.stat(name,dir_fd=parent,follow_symlinks=False)
            require(fd is not None and actual.st_dev==pin.st_dev and actual.st_ino==pin.st_ino,'fixture-changed')
            os.rmdir(name,dir_fd=parent);os.fsync(parent)

def observe(args, policy):
    require(len(args)==5 and args[0]=='observe-v1' and re.fullmatch(r'[1-9][0-9]*',args[1]) and int(args[1])<=4294967294,'request')
    expected_uid=int(args[1]);frame=parse(b64(args[2]));exact(frame,('version','phase','observation'));require(type(frame['version']) is int and frame['version']==1 and frame['phase']=='before','windows-context');before=frame['observation']
    request=parse(b64(args[3]));exact(request,('version','user','home','roots'))
    require(type(request['version']) is int and request['version']==1 and isinstance(request['user'],str) and absolute(request['home']),'request');exact(request['roots'],ROLES)
    context_image=args[4] # fixed sibling image from authenticated host owner, never proposal JSON
    kernel=platform.uname();proc_release=read('/proc/sys/kernel/osrelease');proc_version=read('/proc/version')
    require(presence(kernel.release,proc_release,proc_version,os.environ.get('INSRC_OBSERVED_DISTRO_HINT',''),os.environ.get('WSL_INTEROP',''))=='wsl','wsl-unavailable')
    require(kernel.machine=='x86_64' and kernel.release==proc_release and re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+-microsoft-standard-WSL2',kernel.release),'kernel-unrecognized')
    p=pwd.getpwuid(os.geteuid())
    require(os.getuid()==os.geteuid()==expected_uid and expected_uid!=0 and os.getgid()==os.getegid()==p.pw_gid and p.pw_gid!=0 and p.pw_name==request['user']!='root' and p.pw_dir==request['home'],'linux-user')
    libc=ctypes.CDLL('libc.so.6');libc.gnu_get_libc_version.restype=ctypes.c_char_p;glibc=libc.gnu_get_libc_version().decode('ascii')
    # This file is data: never source/eval an os-release file.
    release_text=read('/etc/os-release');release_values={}
    for line in release_text.splitlines():
        if not line or line.startswith('#'):continue
        key,sep,value=line.partition('=');require(sep and key not in release_values,'distribution-release');release_values[key]=value.strip('"')
    distribution=release_values.get('ID','')+':'+release_values.get('VERSION_ID','')+':'+release_values.get('PRETTY_NAME','')
    actual=dict(kernelRelease=kernel.release,kernelVersion=kernel.version,distributionRelease=distribution,glibcVersion=glibc)
    actor_key='sourceActorHomeRelative' if isinstance(policy,dict) and 'sourceActorHomeRelative' in policy else 'sourceActorPath'
    require(isinstance(policy,dict) and set(policy)==set(('profile','kernelRelease','kernelVersion','distributionRelease','glibcVersion','hostBuild','wslVersion','wslExecutableVersion','contextProbeSha256',actor_key,'sourceActorSha256')),'probe-unqualified')
    actor_path=policy[actor_key]
    if actor_key=='sourceActorHomeRelative':
        # Packaged S1 uses one immutable helper placement under the actual
        # passwd home. Neither proposal JSON nor an environment variable can
        # supply an executable path, and fixture paths never edit these bytes.
        require(isinstance(policy['sourceActorSha256'],str) and re.fullmatch(r'[a-f0-9]{64}',policy['sourceActorSha256']),'probe-unqualified')
        require(actor_path=='.insrc-wsl-bootstrap-v1/helpers/'+policy['sourceActorSha256']+'/insrc-source-actor','probe-unqualified')
        actor_path=p.pw_dir+'/'+actor_path
    require(all(actual[k]==policy[k] for k in actual),'profile-unrecognized')
    root_handles=Roots();result=None
    try:
        rows=mounts(read('/proc/self/mountinfo',1024*1024));views=[];fixture=None
        # All paths and the whole nested topology are validated before writing
        # the fresh private capability fixture. Missing install roots are only
        # described through their existing pinned ancestor, never created here.
        for role in ROLES:
            fd,view=root_handles.inspect(role,request['roots'][role],expected_uid,rows);views.append(view)
            if role=='fixture':fixture=fd
        require(len({v['filesystemUuid'] for v in views})==1,'filesystem-identity')
        host=interop(policy,request,before,expected_uid,root_handles,context_image)
        require(all(host[k]==policy[k] for k in ('hostBuild','wslVersion','wslExecutableVersion')),'profile-unrecognized')
        actor=digest_image(actor_path,policy['sourceActorSha256'],root_handles,expected_uid)
        require(child(['/proc/self/fd/'+str(actor),'preflight'],64,(actor,))==b'SUPPORTED\n','process-capabilities')
        result=capabilities(fixture,request['roots']['fixture']);result.update(pidfd=True,signalZero=True,subreaper=True)
        root_handles.recheck(expected_uid,mounts(read('/proc/self/mountinfo',1024*1024)))
        observation=dict(version=1,phase='observed',presence='wsl',uid=expected_uid,gid=os.getegid(),user=p.pw_name,home=p.pw_dir,bootId=read('/proc/sys/kernel/random/boot_id'),linuxArch='x64',hostBuild=host['hostBuild'],hostArch='x64',wslVersion=host['wslVersion'],wslExecutableVersion=host['wslExecutableVersion'],registrationIdentity=before['registrationIdentity'],windowsOwnerSid=before['windowsOwnerSid'],distributionName=before['distributionName'],profile=policy['profile'],roots=views,capabilities=result,fixtureClosed=True,**actual)
    finally:root_handles.close()
    return observation

def main():
    try:
        require(not POLICY_WIRE.startswith('__INSRC_'),'probe-unqualified')
        result=observe(sys.argv[1:],parse(POLICY_WIRE.encode()))
        wire=json.dumps(result,ensure_ascii=True,separators=(',',':'),sort_keys=True).encode('utf-8');require(len(wire)<=32768,'output-limit')
        sys.stdout.buffer.write(wire+b'\n');return 0
    except Exception as e:
        reason=e.reason if isinstance(e,Refusal) else 'native-unavailable'
        sys.stderr.write('insrc Linux observation: '+type(e).__name__+'\n')
        sys.stdout.write(json.dumps(dict(version=1,phase='unavailable',reason=reason),separators=(',',':'))+'\n');return 2
if __name__=='__main__':sys.exit(main())
INSRC_WSL_PYTHON
