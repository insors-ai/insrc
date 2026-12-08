# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Sealed S1 shell bootstrap, not a user-selected Python/Node command runner.

The packager freezes DESCRIPTOR after signing the private owner assets. Native
Linux/macOS never enter this program. The authenticated Node owner separately
requires a genuine enrolled qualification/production grant before READY.
"""
import ctypes, hashlib, json, os, pathlib, pwd, selectors, signal, stat, subprocess, sys, time
DESCRIPTOR = None

def need(value, reason):
    if not value: raise RuntimeError(reason)

def read_file(path, maximum):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC)
    try:
        before=os.fstat(fd);need(stat.S_ISREG(before.st_mode) and before.st_size<=maximum and not before.st_mode&0o022,'unsafe bootstrap file')
        data=bytearray()
        while len(data)<=maximum:
            chunk=os.read(fd,65536)
            if not chunk:break
            data.extend(chunk)
        after=os.fstat(fd);named=os.lstat(path)
        need(len(data)==before.st_size and (before.st_dev,before.st_ino,before.st_mtime_ns,before.st_ctime_ns)==(after.st_dev,after.st_ino,after.st_mtime_ns,after.st_ctime_ns)==(named.st_dev,named.st_ino,named.st_mtime_ns,named.st_ctime_ns),'changed bootstrap file')
        return bytes(data)
    finally:os.close(fd)

def main():
    need(isinstance(DESCRIPTOR,dict) and set(DESCRIPTOR)=={'root','manifestSha256'},'unprepared WSL entry bootstrap')
    need(os.getuid()==os.geteuid()!=0 and len(sys.argv)==3,'bootstrap credentials/arguments')
    root=pathlib.Path(DESCRIPTOR['root']);need(root.is_absolute() and root.resolve()==root and str(root)==sys.argv[1],'bootstrap installation')
    operation=sys.argv[2];need(operation in ('cli','mcp','control'),'bootstrap operation')
    blob=read_file(root/'out/wsl-owner/assets.v1.json',8388608)
    need(hashlib.sha256(blob).hexdigest()==DESCRIPTOR['manifestSha256'],'bootstrap inventory digest')
    manifest=json.loads(blob);need(manifest['version']==1 and manifest['domain']=='wsl-entry-assets-v1','bootstrap inventory version')
    seen=set()
    for entry in manifest['files']:
        path=pathlib.PurePosixPath(entry['path'])
        need(not path.is_absolute() and '..' not in path.parts and entry['path'] not in seen,'bootstrap inventory path');seen.add(entry['path'])
        target=root/path;need(target.resolve()==target,'bootstrap inventory link')
        need(hashlib.sha256(read_file(target,67108864)).hexdigest()==entry['sha256'],'bootstrap asset digest')
    runtime=manifest['runtime'];distribution=pathlib.Path(runtime['root']);need(distribution.resolve()==distribution,'bootstrap runtime path')
    rows=json.loads(read_file(root/runtime['inventory'],8388608));observed=[]
    def walk(directory):
        for path in sorted(directory.iterdir(),key=lambda p:p.name):
            s=path.lstat();relative=path.relative_to(distribution).as_posix()
            need(s.st_uid in (0,os.getuid()) and (stat.S_ISLNK(s.st_mode) or not s.st_mode&0o022),'runtime owner/mode')
            if stat.S_ISLNK(s.st_mode):
                link=os.readlink(path);need(not os.path.isabs(link) and path.resolve().is_relative_to(distribution),'runtime link');observed.append([relative,'link',link])
            elif stat.S_ISDIR(s.st_mode):observed.append([relative,'directory']);walk(path)
            else:
                need(stat.S_ISREG(s.st_mode),'runtime file type')
                observed.append([relative,'file',s.st_mode&0o111,hashlib.sha256(read_file(path,268435456)).hexdigest()])
    walk(distribution);need(observed==rows,'owned runtime changed')
    node=distribution/'bin/node';need(node.resolve()==node,'runtime executable alias')
    signal.signal(signal.SIGCHLD,signal.SIG_DFL);libc=ctypes.CDLL('libc.so.6',use_errno=True)
    need(libc.prctl(36,1,0,0,0)==0,'entry subreaper');parent=os.getpid()
    def setup():
        if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
    def stopped(_s,_f):raise RuntimeError('entry owner interrupted')
    signal.signal(signal.SIGTERM,stopped);signal.signal(signal.SIGHUP,stopped)
    user=pwd.getpwuid(os.getuid())
    env={'PATH':str(node.parent)+':/usr/bin:/bin:/usr/sbin:/sbin','HOME':user.pw_dir,'LANG':'C.UTF-8',
        'WSL_INTEROP':os.environ.get('WSL_INTEROP',''),'WSL_DISTRO_NAME':os.environ.get('WSL_DISTRO_NAME','')}
    child=subprocess.Popen([str(node),str(root/'out/wsl-owner/entry.mjs'),str(root),operation],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,cwd=root,close_fds=True,preexec_fn=setup)
    pidfd=os.pidfd_open(child.pid);selector=selectors.DefaultSelector();buffers={'input':bytearray(),'output':bytearray(),'error':bytearray()};closing=False;closed_frame=False;deadline=time.monotonic()+150
    for name,stream in [('input',sys.stdin.buffer),('output',child.stdout),('error',child.stderr)]:
        os.set_blocking(stream.fileno(),False);selector.register(stream,selectors.EVENT_READ,name)
    def send(*values):
        for value in values:
            need(isinstance(value,str) and not any(ord(c)<32 or ord(c)==127 for c in value) and len(value.encode())<=8192,'entry response field')
            sys.stdout.buffer.write(value.encode()+b'\0')
        sys.stdout.buffer.flush()
    def close_input():
        nonlocal closing,deadline
        if not closing:
            child.stdin.write(b'close-v1\n');child.stdin.flush();child.stdin.close();closing=True;deadline=time.monotonic()+10
    try:
        while selector.get_map():
            need(time.monotonic()<deadline,'entry reply deadline')
            for key,_ in selector.select(.05):
                name=key.data;data=os.read(key.fd,1024)
                if not data:
                    selector.unregister(key.fileobj)
                    if name=='input':close_input()
                    continue
                buffers[name].extend(data);need(len(buffers[name])<=(16384 if name=='error' else 65536),'entry stream bound')
                if name=='input':
                    while b'\n' in buffers[name]:
                        line,_,tail=buffers[name].partition(b'\n');buffers[name]=bytearray(tail)
                        need(line in (b'check-v1',b'source-route-v1',b'source-control-v1',b'close-v1'),'entry command')
                        if line==b'close-v1':close_input();selector.unregister(sys.stdin.buffer)
                        else:
                            need(not closing,'entry closing');child.stdin.write(line+b'\n');child.stdin.flush();deadline=time.monotonic()+150
                elif name=='output':
                    while b'\n' in buffers[name]:
                        line,_,tail=buffers[name].partition(b'\n');buffers[name]=bytearray(tail);reply=json.loads(line)
                        need(reply.get('version')==1,'entry reply version')
                        phase=reply.get('phase')
                        if phase=='ready':
                            need(reply['root']==str(root) and reply['role'] in ('qualification','production'),'entry role/root')
                            toolchain=reply['toolchain'];send('READY',reply['stateRoot'],reply['role'],toolchain['node'],toolchain['npm'],toolchain['identity']);deadline=float('inf')
                        elif phase=='checked':send('OK');deadline=float('inf')
                        elif phase in ('route','control'):
                            route=reply['route']
                            if route is None:send('ABSENT')
                            elif phase=='route':send('ROUTE',route['launchRoot'],route['runtime'],route['controlRoot'])
                            else:send('CONTROL',route['controlRoot'],route['runtime'],route['installationRoot'])
                            deadline=float('inf')
                        elif phase=='closed':need(closing,'unexpected entry close');closed_frame=True
                        else:raise RuntimeError('unknown entry reply')
            if child.poll() is not None and 'input' in [k.data for k in selector.get_map().values()]:selector.unregister(sys.stdin.buffer)
        need(closing and closed_frame and child.wait(timeout=3)==0 and not buffers['output'],'entry owner did not close: '+bytes(buffers['error']).decode(errors='replace')[-2048:])
        until=time.monotonic()+3
        while True:
            try:pid,status=os.waitpid(-1,os.WNOHANG)
            except ChildProcessError:break
            if pid:need(os.waitstatus_to_exitcode(status)==0,'failed adopted entry child')
            else:need(time.monotonic()<until,'live entry descendant');time.sleep(.01)
        try:send('CLOSED')
        except BrokenPipeError:pass
    finally:
        if child.poll() is None:signal.pidfd_send_signal(pidfd,signal.SIGKILL)
        child.wait(timeout=3)
        until=time.monotonic()+3
        while True:
            try:
                pid,_=os.waitpid(-1,os.WNOHANG)
                if pid:continue
            except ChildProcessError:break
            for value in pathlib.Path('/proc/self/task/'+str(os.getpid())+'/children').read_text().split():
                try:
                    fd=os.pidfd_open(int(value))
                    try:os.waitid(os.P_PIDFD,fd,os.WEXITED|os.WNOHANG|os.WNOWAIT);signal.pidfd_send_signal(fd,signal.SIGKILL)
                    finally:os.close(fd)
                except ProcessLookupError:pass
            need(time.monotonic()<until,'entry cleanup unavailable');time.sleep(.01)
        os.close(pidfd);selector.close();child.stdout.close();child.stderr.close()

if __name__=='__main__':
    try:main()
    except BaseException as error:
        sys.stderr.write('WSL entry bootstrap unavailable: '+str(error)[-2048:]+'\n');sys.exit(2)
