"""Disposable native broker exercise. Invoked as root by the owned guest fixture."""
import json
import os
import plistlib
import signal
import subprocess
import time
import hashlib
import stat
import ctypes

root = os.environ['INSRC_APFS_FIXTURE_ROOT']
probe = root + '/probe'
key = hashlib.sha256((root + '/project').encode()).hexdigest()
writer = root + '/payload-base/.insrc/temp/' + key
state = root + '/state'
uid = int(subprocess.check_output(['/usr/bin/id', '-u', 'subho']))
gid = int(subprocess.check_output(['/usr/bin/id', '-g', 'subho']))
for path in [root + '/payload-base', root + '/payload-base/.insrc', root + '/payload-base/.insrc/temp', writer, state, root + '/project']:
    os.mkdir(path, 0o700)
    os.chown(path, uid, gid)


def run(args):
    return subprocess.run(args, capture_output=True, timeout=30)


def info(path):
    return plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil', 'info', '-plist', path]))


container = info(root + '/filler')['APFSContainerReference']
subprocess.check_call(['/usr/sbin/diskutil', 'apfs', 'addVolume', container, 'APFSX', 'INSRC_T6_BROKER', '-quota', '64m', '-nomount'])
catalog = plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil', 'apfs', 'list', '-plist', container]))
created = [item for group in catalog['Containers'] for item in group['Volumes'] if item['Name'] == 'INSRC_T6_BROKER']
assert len(created) == 1
device = '/dev/' + created[0]['DeviceIdentifier']
volume = {'DeviceNode': device, 'VolumeUUID': created[0]['APFSVolumeUUID']}
os.chmod(device, 0o600)
os.chmod('/dev/r' + device[5:], 0o600)
socket = '/private/var/run/insrc/' + str(uid) + '/' + key + '.sock'
actor = '/private/var/run/insrc/private/' + str(uid) + '-' + key
service = None
held = None
underlying = None


def client(mode, *args):
    return run(['/usr/bin/sudo', '-u', 'subho', probe, mode, writer, *args])


def authority(mode):
    result = run(['/usr/bin/sudo', '-u', 'subho', os.environ['INSRC_APFS_GUEST_NODE'], root + '/work/shared/entry.mjs', root, mode])
    assert result.returncode == 0, result.stdout.decode() + result.stderr.decode()
    print(result.stdout.decode(), end='')


def start():
    process = subprocess.Popen([probe, 'serve-apfs', device, volume['VolumeUUID'], writer, state, str(uid), str(gid)], stdout=subprocess.DEVNULL, stderr=None)
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise AssertionError('broker startup refused: ' + str(process.returncode))
        # A stale socket from the previous owned process is not readiness.
        result = client('scope-apfs', state)
        if result.returncode == 0:
            return process, result.stdout
        time.sleep(.05)
    process.kill()
    process.wait()
    raise AssertionError('broker startup exceeded its bound')


def stop(process):
    process.send_signal(signal.SIGTERM)
    process.wait(timeout=5)


try:
    authority('prepare')
    before_guard = os.stat(writer)
    with open(root + '/control/writer-guard.json', 'w') as stream:
        json.dump({'path': writer, 'device': before_guard.st_dev, 'inode': before_guard.st_ino, 'uid': before_guard.st_uid,
                   'gid': before_guard.st_gid, 'mode': stat.S_IMODE(before_guard.st_mode), 'flags': before_guard.st_flags}, stream)
    os.seteuid(uid)
    underlying = os.open(writer, os.O_RDONLY)
    os.seteuid(0)
    arguments = ['serve-apfs', device, volume['VolumeUUID'], writer, state, str(uid), str(gid)]
    assert run([root + '/release-probe', *arguments]).returncode == 7
    assert run(['/usr/bin/sudo', '-u', 'subho', probe, *arguments]).returncode == 7
    service, initial = start()
    assert initial.startswith(b'SCOPE1 0 0\nAPFS2 '), initial
    assert info(writer)['VolumeUUID'] == volume['VolumeUUID']
    guarded = os.fstat(underlying)
    assert guarded.st_uid == 0 and stat.S_IMODE(guarded.st_mode) == 0 and guarded.st_flags & stat.SF_IMMUTABLE
    os.seteuid(uid)
    try:
        try:
            os.mkdir('underlying-bypass', dir_fd=underlying)
            raise AssertionError('retained underlying FD accepted a writer')
        except PermissionError:
            pass
        assert ctypes.CDLL(None, use_errno=True).fchflags(underlying, 0) != 0
    finally:
        os.seteuid(0)
    assert run([probe, *arguments]).returncode == 7
    authority('admit')
    os.seteuid(uid)
    with open(writer + '/sentinel', 'wb') as stream:
        stream.write(b'original payload sentinel')
    held = os.open(writer + '/sentinel', os.O_RDWR)
    os.seteuid(0)
    result = client('freeze-apfs', state)
    assert result.returncode == 8, (result.returncode, result.stderr)
    assert client('scope-apfs', state).stdout.startswith(b'SCOPE1 1 0\n')
    assert open(writer + '/sentinel', 'rb').read() == b'original payload sentinel'
    stop(service)
    service = None
    assert run([probe, *arguments]).returncode == 7
    assert open(writer + '/sentinel', 'rb').read() == b'original payload sentinel'
    os.close(held)
    held = None
    service, recovered_busy = start()
    assert recovered_busy.startswith(b'SCOPE1 1 0\n'), recovered_busy
    # Writer-root substitution cannot trick the broker into mounting over or
    # observing the replacement, and refusal preserves both directories.
    saved_writer = writer + '-saved'
    guarded_flags = os.stat(writer).st_flags
    assert guarded_flags & stat.SF_IMMUTABLE
    assert run(['/usr/bin/sudo', '-u', 'subho', '/bin/mkdir', writer + '/blocked']).returncode != 0
    assert run(['/usr/bin/sudo', '-u', 'subho', '/bin/mv', writer, saved_writer]).returncode != 0
    assert run(['/usr/bin/sudo', '-u', 'subho', '/bin/chflags', 'noschg', writer]).returncode != 0
    os.chflags(writer, guarded_flags & ~stat.SF_IMMUTABLE)
    os.rename(writer, saved_writer)
    os.mkdir(writer, 0o700)
    os.chown(writer, uid, gid)
    with open(writer + '/substitute', 'wb') as stream:
        stream.write(b'substitute sentinel')
    assert client('scope-apfs', state).returncode != 0
    authority('unavailable')
    assert open(writer + '/substitute', 'rb').read() == b'substitute sentinel'
    os.unlink(writer + '/substitute')
    os.rmdir(writer)
    os.rename(saved_writer, writer)
    os.chflags(writer, guarded_flags)
    os.rename(state, state + '-saved')
    os.mkdir(state, 0o700)
    os.chown(state, uid, gid)
    assert client('scope-apfs', state).returncode != 0
    os.rmdir(state)
    os.rename(state + '-saved', state)
    os.chmod(device, 0o660)
    assert client('scope-apfs', state).returncode != 0
    os.chmod(device, 0o600)
    assert client('scope-apfs', state).stdout.startswith(b'SCOPE1 1 0\n')
    authority('sealed')
    assert not os.path.exists(writer + '/sentinel')
    assert run(['/usr/bin/sudo', '-u', 'subho', '/bin/mkdir', writer + '/restart-bypass']).returncode != 0
    assert run(['/usr/bin/sudo', '-u', 'subho', '/bin/cat', actor + '/sentinel']).returncode != 0
    forced = run(['/usr/bin/sudo', '-u', 'subho', '/usr/sbin/diskutil', 'unmount', 'force', device])
    assert forced.returncode != 0, 'sealed service allowed an unprivileged forced unmount: ' + repr(forced.stdout)
    view = info(actor)
    target = client('target-apfs', str(os.stat(actor).st_dev), str(os.stat(actor).st_ino), 'sentinel')
    assert target.returncode == 0 and target.stdout.startswith(b'TARGET '), target
    stop(service)
    service = None
    # The mounted writer path is empty: stale broker socket must refuse rather
    # than fall back to an unrelated direct observation of that directory.
    assert client('probe-apfs').returncode != 0
    authority('unavailable')
    assert not os.path.exists(writer + '/sentinel')
    forced = run(['/usr/bin/sudo', '-u', 'subho', '/usr/sbin/diskutil', 'unmount', 'force', device])
    assert forced.returncode != 0, 'sealed restart gap allowed an unprivileged forced unmount: ' + repr(forced.stdout)
    # A foreign seal is preserved rather than interpreted as writer permission.
    seal = '/private/var/db/insrc-managed-temp-apfs/' + str(uid) + '-' + key + '.seal'
    with open(seal, 'wb') as stream:
        stream.write(b'UNKNOWN-SEAL\n')
    assert run([probe, *arguments]).returncode == 7
    assert open(seal, 'rb').read() == b'UNKNOWN-SEAL\n'
    assert not os.path.exists(writer + '/sentinel')
    with open(seal, 'wb') as stream:
        stream.write(b'APFSFIXTURE1\n')
    service, recovered = start()
    assert recovered.startswith(b'SCOPE1 1 0\n'), recovered
    authority('sealed')
    assert info(actor)['VolumeUUID'] == view['VolumeUUID']
    assert not os.path.exists(writer + '/sentinel')
    assert client('thaw-apfs', state).returncode == 0
    assert client('scope-apfs', state).stdout.startswith(b'SCOPE1 0 0\n')
    authority('thawed')
    assert open(writer + '/sentinel', 'rb').read() == b'original payload sentinel'
    print('PASS: release and unprivileged provisioning, competing brokers, substitution and unknown seals fail closed')
    print('PASS: APFS broker refuses retained writers, persists seals, recovers privately and preserves payload')
    print('PASS: immutable public mountpoint denies underlying FD writes, rename and flag clearing across broker restart')
    claim = json.load(open(state + '/admission-claim.json'))
    binding = json.load(open(state + '/scopes/' + key + '/entries.json'))['apfs']

    def batch_view():
        frame = client('scope-apfs', state)
        assert frame.returncode == 0
        fields = frame.stdout.split(b'\n')[1].decode().split(' ')
        return fields[2], fields[3], str((int(fields[4]) << 32) | int(fields[5]))

    dev, ino, mount = batch_view()
    journal = json.dumps({'version': 3, 'claim': claim, 'mount': mount, 'apfs': binding}, separators=(',', ':')).encode()
    journal_name = state + '/sweep-removal-' + claim['claimId'] + '.json'
    os.seteuid(uid)
    with open(journal_name, 'xb') as stream:
        os.chmod(journal_name, 0o600)
        stream.write(journal)
        stream.flush()
        os.fsync(stream.fileno())
    os.seteuid(0)
    digest = hashlib.sha256(journal).hexdigest()
    statuses = []
    for batch in range(3):
        dev, ino, mount = batch_view()
        result = client('batch-apfs', volume['VolumeUUID'].lower(), dev, ino, mount, claim['target'],
                        claim['quarantineTarget'], digest, claim['identity']['inode'], claim['identity']['changeNs'])
        statuses.append(result.returncode)
        assert result.returncode == (9 if batch < 2 else 0), (batch, result.returncode, result.stdout, result.stderr)
        assert not os.path.exists(writer + '/' + claim['target'])
        if batch == 0:
            assert len(os.listdir(actor + '/' + claim['quarantineTarget'])) == 193
            stop(service)
            service = None
            service, recovered = start()
            assert recovered.startswith(b'SCOPE1 1 0\n')
            authority('sealed')
    receipt = state + '/sweep-removal-' + claim['claimId'] + '.receipt'
    assert open(receipt, 'rb').read() == ('REMOVED ' + digest + '\n').encode()
    assert not os.path.exists(actor + '/' + claim['quarantineTarget'])
    assert client('thaw-apfs', state).returncode == 7
    assert client('scope-apfs', state).stdout.startswith(b'SCOPE1 1 0\n')
    assert json.load(open(state + '/scopes/' + key + '/entries.json'))['claims'], 'native receipt cannot settle authority'
    print('PASS: APFS native actor removes 321 files in 128-entry pages across restart and retains the authority seal')
    authority('recover')
    assert client('scope-apfs', state).stdout.startswith(b'SCOPE1 0 0\n')
    assert open(writer + '/sentinel', 'rb').read() == b'original payload sentinel'
    authority('sweep')
    authority('unregistered')
    if os.environ.get('INSRC_APFS_RETIREMENT_FAULTS') == '1':
        authority('retirement-faults')
    with open(state + '/fault-protocol.json', 'w') as stream:
        json.dump(os.environ.get('INSRC_APFS_PROOF_FAULT') == '1', stream)
    os.chown(state + '/fault-protocol.json', uid, gid)
    os.chmod(state + '/fault-protocol.json', 0o600)
    authority('fault-prepare')
    pause = int(os.environ.get('INSRC_APFS_ACTOR_PAUSE', '5'))
    assert pause in range(1, 8)
    with open(state + '/fault-stage.json', 'w') as stream:
        json.dump(pause, stream)
    os.chown(state + '/fault-stage.json', uid, gid)
    os.chmod(state + '/fault-stage.json', 0o600)
    assert client('pause-apfs', state, str(pause)).returncode == 0
    actor_client = subprocess.Popen(['/usr/bin/sudo', '-u', 'subho', os.environ['INSRC_APFS_GUEST_NODE'], root + '/work/shared/entry.mjs', root, 'fault-start'], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    deadline = time.monotonic() + 15
    stopped = False
    while time.monotonic() < deadline:
        observed, status = os.waitpid(service.pid, os.WNOHANG | os.WUNTRACED)
        if observed:
            assert os.WIFSTOPPED(status), 'owned broker exited before the interruption barrier'
            stopped = True
            break
        time.sleep(.01)
    # Kill and drain the retained broker even if readiness failed. Its process
    # contains the actor; there is no detached mutation child to outlive it.
    service.kill()
    service.wait(timeout=5)
    service = None
    output, errors = actor_client.communicate(timeout=10)
    assert stopped, 'native actor did not reach the explicit unlink barrier'
    assert actor_client.returncode == 0, output.decode() + errors.decode()
    service, recovered = start()
    assert recovered.startswith(b'SCOPE1 1 0\n')
    authority('fault-recover')
    remaining_view = writer if pause in [3, 7] else actor
    assert open(remaining_view + '/sentinel', 'rb').read() == b'original payload sentinel'
    print('ACTOR_PAUSE=' + str(pause))
    print(json.dumps({'volumeUuid': volume['VolumeUUID'], 'writer': writer, 'state': state, 'socket': socket, 'actor': actor}))
finally:
    os.seteuid(0)
    if held is not None:
        os.close(held)
    if underlying is not None:
        os.close(underlying)
    if service is not None:
        stop(service)
    # Keep durable records as fixture evidence, after the only owned server is
    # drained. Their random scope cannot be reused by another fixture.
    for suffix in ['cfg', 'seal', 'lock']:
        path = '/private/var/db/insrc-managed-temp-apfs/' + str(uid) + '-' + key + '.' + suffix
        if os.path.exists(path):
            os.rename(path, root + '/control/broker.' + suffix)
    import glob
    for path in glob.glob('/private/var/db/insrc-managed-temp-apfs/' + str(uid) + '-' + key + '.*.progress'):
        os.rename(path, root + '/control/' + os.path.basename(path))
    if os.path.exists(socket):
        os.unlink(socket)
