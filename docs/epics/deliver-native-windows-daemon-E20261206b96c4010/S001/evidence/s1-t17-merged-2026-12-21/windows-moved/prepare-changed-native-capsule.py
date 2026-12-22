#!/usr/bin/env python3
"""Derive the diagnostic capsule from an already generated positive capsule.

Use the original signed request and enrolled profile. The Windows launcher
must pin the derived capsule digest and refresh the test authority trust.
The probe refuses every scope-opening request and restores its fixture file.
"""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("positive_capsule", type=Path)
parser.add_argument("negative_capsule", type=Path)
args = parser.parse_args()
capsule = args.positive_capsule.read_text(encoding="utf-8")
scope_callback = 'partial(open_qualification_scope,trusted=isolated,export_to_host=export_to_host)'
if capsule.count(scope_callback) != 1:
    raise ValueError('qualification scope callback differs')
capsule=capsule.replace('partial(open_qualification_scope,trusted=isolated,export_to_host=export_to_host)', 'refuse_scope')
hook=r'''
from pathlib import Path
import inspect, signal, stat, tempfile
negative = {"scopeAttempted": False, "workerRefused": False}
def refuse_scope(*args, **kwargs):
    negative["scopeAttempted"] = True
    raise ValueError("negative probe cannot allocate a native fixture")
original_wait = wait_for_control_child
def wait_for_control_child(child, seconds):
    result = original_wait(child, seconds)
    frame = inspect.currentframe().f_back
    if frame.f_code.co_name == "run_qualification_control":
        stderr = os.pread(frame.f_locals["diagnostics"].fileno(), 131072, 0).decode("utf8","replace")
        negative["workerRefused"] = "WSL admission refused: artifact" in stderr
        negative["workerDiagnostics"] = [line[:220] for line in stderr.splitlines() if "Error:" in line or "inventory changed" in line or "reason:" in line][-8:]
        negative["workerExited"] = True
        negative["workerStatus"] = result
    return result
def stop_negative(_signum,_frame):
    raise InterruptedError("negative probe interrupted")
for signo in (signal.SIGTERM,signal.SIGINT,signal.SIGHUP):
    signal.signal(signo,stop_negative)

def negative_run():
    candidate = Path(trusted["candidate"]).resolve(strict=True)
    relative = "node_modules/fs-ext/build/Release/fs_ext.node"
    pin = next(row for row in trusted["nativePins"] if row["path"] == relative)
    target = candidate / relative
    assert target == target.resolve(strict=True)
    info = target.stat()
    assert stat.S_ISREG(info.st_mode) and info.st_uid == trusted["uid"]
    data = target.read_bytes()
    expected = hashlib.sha256(data).hexdigest()
    assert expected == pin["sha256"] and len(data)>0
    changed = data[:-1]+bytes([data[-1]^1])
    temporary = Path(tempfile.mkdtemp(prefix="qf-changed-native-",dir=candidate.parent))
    backup = temporary/"original"
    altered = temporary/"replacement"
    os.link(target,backup,follow_symlinks=False)
    with altered.open("xb") as file:
        os.fchown(file.fileno(),info.st_uid,info.st_gid)
        os.fchmod(file.fileno(),stat.S_IMODE(info.st_mode))
        file.write(changed)
        file.flush()
        os.fsync(file.fileno())
    for directory in (temporary,candidate.parent):
        fd=os.open(directory,os.O_RDONLY|os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
    try:
        os.replace(altered,target)
        assert hashlib.sha256(target.read_bytes()).hexdigest()==hashlib.sha256(changed).hexdigest()
        try:
            with stage_qualification_control(trusted) as staged:
                run_qualification_control(staged,request,export_to_windows)
        except (ValueError, OSError, RuntimeError) as error:
            negative["controllerStopped"] = True
            negative["controllerStopType"] = type(error).__name__
        else:
            raise ValueError("negative probe produced a native receipt")
    finally:
        os.replace(backup,target)
        assert hashlib.sha256(target.read_bytes()).hexdigest()==expected
        os.utime(target,ns=(info.st_atime_ns,info.st_mtime_ns))
        fd=os.open(target.parent,os.O_RDONLY|os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
        if altered.exists(): altered.unlink()
        temporary.rmdir()
        negative.update(relativePath=relative, originalSha256=expected, changedSha256=hashlib.sha256(changed).hexdigest(), restoredSha256=hashlib.sha256(target.read_bytes()).hexdigest())
    assert negative.get("workerExited") and negative["workerRefused"] and not negative["scopeAttempted"]
    assert negative.get("controllerStopped")
    wrapper=json.loads(request["envelope"])
    grant=json.loads(base64.b64decode(wrapper["payload"]))
    assert grant["payload"]["sequence"]==27
    negative.update(sequence=27,admissionReason="artifact",registrationIdentity=grant["context"]["binding"]["registrationIdentity"],grantEnvelopeSha256=hashlib.sha256(request["envelope"].encode()).hexdigest())
    sys.stderr.write("QUALIFICATION_CHANGED_NATIVE "+json.dumps(negative,separators=(",",":"))+"\n")
    sys.stderr.flush()

try:
    trusted["stateRootInode"] = require_invocation_readiness(trusted, invocation_readiness)
    negative_run()
except BaseException as problem:
    sys.stderr.write("QUALIFICATION_NEGATIVE_ERROR "+type(problem).__name__+" "+str(problem)[:200]+" "+json.dumps(negative,separators=(",",":"))+"\n")
finally:
    raise SystemExit(2)
'''
start='try:\n    trusted["stateRootInode"] = require_invocation_readiness(trusted, invocation_readiness)'
assert capsule.count(start)==1
capsule=capsule[:capsule.index(start)]+hook
compile(capsule,'<changed-native-capsule>','exec')
with args.negative_capsule.open("x", encoding="utf-8") as output:
    output.write(capsule)
