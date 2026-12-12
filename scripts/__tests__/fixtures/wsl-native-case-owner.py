# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Private subprocess owner, invoked only by the admitted native suite.

No application CLI, provider, user keychain, generic shell or cleanup command.
The trusted parent pins these bytes and candidate/runtime material before launch.
Every child is retained, bounded and reaped. An actual ECHILD ends ownership.
"""
import ctypes, hashlib, json, os, pathlib, secrets, selectors, signal, stat, subprocess, sys, time
_confirmed_closed=False
_closed_logs=[]
_credential_cleanup=None

def need(ok, reason):
    if not ok: raise RuntimeError(reason)

def run_case(config):
    global _confirmed_closed,_closed_logs,_credential_cleanup
    need(set(config)=={'node','candidate','directory','definition','nativePins','workerSha256'},'case fields')
    need(os.getuid()==os.geteuid()!=0,'case user')
    directory=pathlib.Path(config['directory'])
    need(directory.is_absolute() and directory.resolve()==directory,'case path')
    info=directory.lstat()
    need(stat.S_ISDIR(info.st_mode) and info.st_uid==os.getuid() and stat.S_IMODE(info.st_mode)==0o700,'case directory')
    worker=pathlib.Path(__file__).with_name('wsl-native-case-worker.mjs')
    need(hashlib.sha256(worker.read_bytes()).hexdigest()==config['workerSha256'],'case worker bytes')
    signal.signal(signal.SIGCHLD,signal.SIG_DFL)
    libc=ctypes.CDLL('libc.so.6',use_errno=True)
    need(libc.prctl(36,1,0,0,0)==0,'case subreaper')
    parent=os.getpid();actors=[];adopted=[];selector=selectors.DefaultSelector();deadline=time.monotonic()+30
    def expired(_signal,_frame):raise RuntimeError('case owner interrupted')
    signal.signal(signal.SIGALRM,expired);signal.signal(signal.SIGTERM,expired);signal.signal(signal.SIGHUP,expired);signal.alarm(35)
    fd=os.open(directory,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC)
    alias='/proc/'+str(parent)+'/fd/'+str(fd)
    def check():
        need(time.monotonic()<deadline,'case deadline')
        now=directory.lstat();held=os.fstat(fd)
        need((now.st_dev,now.st_ino,now.st_mode,now.st_uid)==(held.st_dev,held.st_ino,held.st_mode,held.st_uid)==(info.st_dev,info.st_ino,info.st_mode,info.st_uid),'case directory changed')
    def setup():
        os.setsid()
        if libc.prctl(1,signal.SIGKILL,0,0,0)!=0 or os.getppid()!=parent:os._exit(125)
    def launch(name,command,environment,data=b''):
        check()
        p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=environment,cwd=directory,close_fds=True,preexec_fn=setup)
        actor={'name':name,'p':p,'pidfd':os.pidfd_open(p.pid),'output':[bytearray(),bytearray()]};actors.append(actor)
        for index,stream in enumerate((p.stdout,p.stderr)):
            os.set_blocking(stream.fileno(),False);selector.register(stream,selectors.EVENT_READ,(actor,index))
        p.stdin.write(data);p.stdin.close();return actor
    def pump():
        check()
        for key,_ in selector.select(.02):
            actor,index=key.data;data=os.read(key.fd,1024)
            if not data:selector.unregister(key.fileobj)
            else:
                actor['output'][index].extend(data)
                need(len(actor['output'][index])<=16384,'case log bound')
    def service_alive():
        for actor in actors:
            if actor['name'] in ('dbus','secret-service'):need(actor['p'].poll() is None,'private service exited')
    credential=config['definition']['operation']=='credential'
    if credential:_credential_cleanup='unnecessary'
    def logs():
        return [{'name':a['name'],'stdoutSha256':hashlib.sha256(a['output'][0]).hexdigest(),
            'stderrSha256':hashlib.sha256(a['output'][1]).hexdigest(),
            'stdout':None if a['name'] in ('operation','credential-recovery') else bytes(a['output'][0]).decode(errors='replace'),
            'stdoutSource':'observed' if a['name'] in ('operation','credential-recovery') else 'inline',
            'stderr':None if credential and a['name'] in ('operation','credential-recovery')
            else bytes(a['output'][1]).decode(errors='replace')} for a in actors]
    env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','GSETTINGS_BACKEND':'memory'}
    operation=None
    try:
        for key,name in [('HOME','home'),('XDG_DATA_HOME','data'),('XDG_CONFIG_HOME','config'),('XDG_RUNTIME_DIR','run'),('XDG_CACHE_HOME','cache')]:
            path=directory/name;path.mkdir(mode=0o700);env[key]=str(path)
        bus_prefix=''
        if credential:
            (directory/'keyring').mkdir(mode=0o700)
            bus_prefix='unix:path='+alias+'/bus.sock'
            bus=launch('dbus',['/usr/bin/dbus-daemon','--session','--nofork','--nopidfile','--address='+bus_prefix,'--print-address=1'],env)
            while b'\n' not in bus['output'][0]:pump();service_alive()
            address=bytes(bus['output'][0]).splitlines()[0].decode('ascii')
            need(address.startswith(bus_prefix+',guid=') and len(address)<256,'private bus address')
            env['DBUS_SESSION_BUS_ADDRESS']=address
            launch('secret-service',['/usr/bin/gnome-keyring-daemon','--foreground','--unlock','--components=secrets','--control-directory',alias+'/keyring'],env,secrets.token_hex(32).encode()+b'\n')
            # Wait for this private service to own the name. Fixed read-only
            # D-Bus query is itself retained/reaped; it never activates a service.
            ready_until=time.monotonic()+5
            while True:
                query=launch('service-ready',['/usr/bin/dbus-send','--session','--print-reply','--dest=org.freedesktop.DBus','/org/freedesktop/DBus','org.freedesktop.DBus.NameHasOwner','string:org.freedesktop.secrets'],env)
                while query['p'].poll() is None:pump()
                while any(key.data[0] is query for key in selector.get_map().values()):pump()
                ready=query['p'].wait()==0 and b'boolean true' in query['output'][0]
                actors.remove(query);os.close(query['pidfd']);query['p'].stdout.close();query['p'].stderr.close()
                service_alive()
                if ready:break
                need(time.monotonic()<ready_until,'secret service unavailable');time.sleep(.02)
        payload={k:config[k] for k in ('candidate','directory','definition','nativePins')};payload['busPrefix']=bus_prefix
        if credential:payload['credentialService']='insrc-native-fixture-'+secrets.token_hex(16)
        # A worker can mutate the keyring immediately after launch. If the bus
        # dies or the worker is stopped before a receipt, absence is unproven.
        if credential:_credential_cleanup='unconfirmed'
        operation=launch('operation',[config['node'],str(worker)],env,json.dumps(payload).encode())
        while operation['p'].poll() is None:pump();service_alive()
        # Drain final pipe bytes before interpreting bounded JSON.
        while any(key.data[0] is operation for key in selector.get_map().values()):pump()
        exit_code=operation['p'].wait()
        if credential and exit_code!=0:
            diagnostic=bytes(operation['output'][1]).decode(errors='replace')
            for state in ('unnecessary','confirmed','unconfirmed'):
                if any(line.startswith('Error: credential fixture failed at ')
                       and line.endswith('; cleanup '+state) for line in diagnostic.splitlines()):
                    _credential_cleanup=state
            raise RuntimeError('credential operation failed')
        need(exit_code==0,'native case failed: '+bytes(operation['output'][1]).decode(errors='replace')[-3000:])
        observed=json.loads(operation['output'][0]);service_alive()
        if credential:
            need(observed.get('credential')=='synthetic-overwrite-and-deletion-confirmed',
                 'credential deletion observation missing')
            _credential_cleanup='confirmed'
        # Long-lived services are explicitly stopped through their retained
        # pidfds, then waited. A timeout/forced kill can never become a pass.
        for actor in reversed(actors):
            if actor is not operation:
                signal.pidfd_send_signal(actor['pidfd'],signal.SIGTERM)
                code=actor['p'].wait(timeout=3)
                need(code in (0,-signal.SIGTERM),'service teardown failure')
        while selector.get_map():pump()
        until=time.monotonic()+3
        while True:
            try:pid,status=os.waitpid(-1,os.WNOHANG)
            except ChildProcessError:break
            if pid:
                code=os.waitstatus_to_exitcode(status);adopted.append({'pid':pid,'exitCode':code});need(code==0,'failed adopted child')
            else:need(time.monotonic()<until,'live descendant');time.sleep(.01)
        check()
        return {'observed':observed,'actorsClosed':True,'kernelNoChildren':True,'adopted':adopted,
            'logs':logs()}
    except BaseException:
        if credential and operation is not None and _credential_cleanup=='unconfirmed':
            # Stop the writer before a second worker queries the same live
            # private service. Never fall back to a different or ambient bus.
            deadline=time.monotonic()+3
            signal.alarm(4)
            try:
                if operation['p'].poll() is None:signal.pidfd_send_signal(operation['pidfd'],signal.SIGKILL)
                operation['p'].wait(timeout=1)
                service_alive()
                recovery=launch('credential-recovery',[config['node'],str(worker)],env,
                                json.dumps({**payload,'credentialRecovery':True}).encode())
                while recovery['p'].poll() is None:pump();service_alive()
                while any(key.data[0] is recovery for key in selector.get_map().values()):pump()
                if recovery['p'].wait()==0 and json.loads(recovery['output'][0]).get('credential')=='synthetic-recovery-absence-confirmed':
                    service_alive()
                    _credential_cleanup='confirmed'
            except Exception:
                pass
            finally:
                signal.alarm(0)
        raise
    finally:
        # Failure cleanup signals only retained direct handles and kernel-proven
        # adopted children, never a process discovered by name or external PID.
        for actor in reversed(actors):
            p=actor['p']
            if p.poll() is None:signal.pidfd_send_signal(actor['pidfd'],signal.SIGKILL)
            p.wait(timeout=2);os.close(actor['pidfd']);p.stdout.close();p.stderr.close()
        until=time.monotonic()+3
        while True:
            try:
                pid,_=os.waitpid(-1,os.WNOHANG)
                if pid:continue
            except ChildProcessError:break
            names=pathlib.Path('/proc/self/task/'+str(parent)+'/children').read_text()
            need(len(names)<=65536,'child cleanup bound')
            for name in names.split():
                try:
                    childfd=os.pidfd_open(int(name))
                    try:
                        os.waitid(os.P_PIDFD,childfd,os.WEXITED|os.WNOHANG|os.WNOWAIT)
                        signal.pidfd_send_signal(childfd,signal.SIGKILL)
                    finally:os.close(childfd)
                except ProcessLookupError:pass
            need(time.monotonic()<until,'case cleanup unavailable');time.sleep(.01)
        selector.close();os.close(fd);_closed_logs=logs();_confirmed_closed=True

if __name__=='__main__':
    try:
        data=sys.stdin.buffer.read(32769);need(0<len(data)<=32768,'case input bound')
        print(json.dumps(run_case(json.loads(data)),separators=(',',':')))
    except BaseException as error:
        reason=str(error)[-4096:] if _credential_cleanup is None else 'credential case unavailable; cleanup '+_credential_cleanup
        receipt={'phase':'unavailable','error':reason,
                 'actorsClosed':_confirmed_closed,'kernelNoChildren':_confirmed_closed,'logs':_closed_logs}
        if _credential_cleanup is not None:receipt['credentialCleanup']=_credential_cleanup
        print(json.dumps(receipt));sys.exit(2)
