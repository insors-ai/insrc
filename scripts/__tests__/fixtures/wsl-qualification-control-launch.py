# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Fixed bridge from the verified Windows controller to the WSL run owner."""

import ctypes
import errno
import hashlib
import json
import os
import re
import resource
import shutil
import signal
import subprocess
import time
import stat
import tempfile
from contextlib import ExitStack, contextmanager
from functools import partial
from pathlib import Path


def require_invocation_readiness(trusted, readiness):
    binding = trusted["context"]["binding"]
    path = trusted["stateRoot"]
    fd = open_canonical_directory(path)
    try:
        info = os.fstat(fd)
        observed = f"{info.st_uid}:{stat.S_IMODE(info.st_mode):o}:directory:{info.st_dev}:{info.st_ino}"
        filesystem = subprocess.run(
            ["/usr/bin/findmnt", "--target", path, "--noheadings", "--output", "FSTYPE,UUID,ID"],
            check=True, timeout=5, capture_output=True, text=True,
            env={"PATH":"/usr/bin:/bin", "LANG":"C"},
        ).stdout.strip().split()
        if (readiness.get("domain") != "insrc-wsl-qualification-readiness-v1"
                or readiness.get("distro") != binding["distributionName"]
                or readiness.get("uid") != trusted["uid"] or readiness.get("gid") != trusted["gid"]
                or readiness.get("stateRoot") != path or binding["stateRoot"] != path
                or binding["linuxUid"] != trusted["uid"]
                or readiness.get("stateRootIdentity") != observed
                or readiness.get("privateMountAndPidNamespace") is not True
                or filesystem != ["ext4", trusted["filesystemUuid"], str(trusted["fixtureMount"][1])]
                or readiness.get("filesystemUuid") != trusted["filesystemUuid"]
                or readiness.get("stateRootMount", "").split() != filesystem
                or mount_identity(fd) != tuple(trusted["fixtureMount"])):
            raise ValueError("readiness does not match the admitted invocation")
        return info.st_ino
    finally:
        os.close(fd)


def verify_ready_state_root(fd, trusted):
    info = os.fstat(fd)
    if (mount_identity(fd) != tuple(trusted["fixtureMount"])
            or info.st_ino != trusted["stateRootInode"]
            or info.st_uid != trusted["uid"] or stat.S_IMODE(info.st_mode) != 0o700):
        raise ValueError("admitted state root changed after readiness")
    return info


def wait_for_control_child(child, seconds):
    deadline = time.monotonic() + seconds
    while True:
        reaped, status = os.waitpid(child, os.WNOHANG)
        if reaped == child:
            return status
        if time.monotonic() >= deadline:
            raise TimeoutError("qualification control child did not close")
        time.sleep(0.01)


def require_protected_launch_file(path, expected_digest):
    # The attested launcher stages these fixed paths in its protected setup
    # area before any enrolled-user control process starts.
    root = open_canonical_directory(os.path.dirname(path))
    try:
        fd = os.open(os.path.basename(path), READ_FILE, dir_fd=root)
        try:
            info = os.fstat(fd)
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0
                    or info.st_mode & 0o222):
                raise ValueError("qualification control executable is not protected")
            with os.fdopen(os.dup(fd),"rb") as source:
                if hashlib.file_digest(source,"sha256").hexdigest() != expected_digest:
                    raise ValueError("qualification control executable bytes differ")
        finally:
            os.close(fd)
    finally:
        os.close(root)


@contextmanager
def stage_qualification_control(trusted):
    """Create independent measured runtime and harness copies before exec."""
    scratch = "/var/tmp"
    parent = open_canonical_directory(scratch)
    try:
        info = os.fstat(parent)
        if info.st_uid != 0 or not info.st_mode & stat.S_ISVTX:
            raise ValueError("qualification staging requires root-owned sticky scratch")
    finally:
        os.close(parent)
    root = Path(tempfile.mkdtemp(prefix="insrc-qf-control-", dir=scratch))
    root.chmod(0o755)
    try:
        with ExitStack() as stack:
            for label, source_path, rows, copier in (
                ("runtime", trusted["controlRuntime"], trusted["controlRuntimeEntries"], project_official_runtime),
                ("harness", trusted["harness"], trusted["harnessEntries"], project_candidate_tree),
            ):
                path = str(root/label)
                os.mkdir(path,0o755)
                source = open_canonical_directory(source_path)
                stack.callback(os.close,source)
                destination = open_canonical_directory(path)
                stack.callback(os.close,destination)
                copier(source,destination,rows)
                os.fchmod(destination,0o555)
            yield {**trusted,"controlNode":str(root/"runtime/bin/node"),
                   "controlEntry":str(root/"harness/scripts/entry.mjs")}
    finally:
        shutil.rmtree(root)


CONTROL_OUTPUT_LIMIT = 256 * 1024


def read_qualification_receipt(state, status, output):
    if state != "settled" or status != 0:
        raise ValueError("qualification did not settle or its control worker failed")
    output.seek(0)
    data = output.read(CONTROL_OUTPUT_LIMIT + 1)
    if not data or len(data) > CONTROL_OUTPUT_LIMIT:
        raise ValueError("qualification receipt missing or oversized")
    receipt = json.loads(data)
    if (not isinstance(receipt, dict) or set(receipt) != {
            "qualification", "phase", "caseCount", "deletionConfirmed",
            "preDisposalEvidenceSha256", "terminalEvidenceSha256"}
            or receipt["qualification"] is not False or receipt["phase"] != "passed"
            or receipt["deletionConfirmed"] is not True
            or type(receipt["caseCount"]) is not int or receipt["caseCount"] <= 0
            or any(not isinstance(receipt[key], str) or not re.fullmatch(r"[a-f0-9]{64}", receipt[key])
                   for key in ("preDisposalEvidenceSha256", "terminalEvidenceSha256"))):
        raise ValueError("invalid qualification receipt")
    return receipt


def run_qualification_control(trusted, admission_request, export_to_host):
    """Launch the single frozen enrolled control worker, then own its channel."""
    if os.getresuid() != (0,0,0) or trusted["uid"] <= 0 or trusted["gid"] <= 0:
        raise PermissionError("expected fixed privileged WSL controller")
    binding = open_canonical_directory(trusted["stateRoot"])
    try:
        verify_ready_state_root(binding, trusted)
    finally:
        os.close(binding)
    require_protected_launch_file(trusted["controlNode"], trusted["controlNodeSha256"])
    require_protected_launch_file(trusted["controlEntry"], trusted["controlEntrySha256"])
    if set(admission_request) != {"operation","envelope"} or admission_request["operation"] != "run":
        raise ValueError("fixed supervisor only accepts a qualification run envelope")
    payload=json.dumps(admission_request,separators=(",",":")).encode()
    if len(payload)>65536:
        raise ValueError("qualification control request too large")
    controller, peer = qualification_socketpair()
    with (controller, peer, tempfile.TemporaryFile() as input_file,
          tempfile.TemporaryFile() as output, tempfile.TemporaryFile() as diagnostics):
        input_file.write(payload)
        input_file.seek(0)
        parent = os.getpid()
        child = os.fork()
        if child == 0:
            try:
                controller.close()
                # Keep Windows interop in the original namespace, but wait for
                # the privileged parent to finish and verify namespace setup.
                peer.settimeout(15)
                if peer.recv(1) != b"\x01":
                    raise ValueError("qualification namespace readiness unavailable")
                peer.settimeout(None)
                libc = ctypes.CDLL(None,use_errno=True)
                # Duplicate the inputs before changing fd 3, which could
                # otherwise replace one of the original inherited handles.
                inherited = [os.dup(fd) for fd in (
                    input_file.fileno(),output.fileno(),diagnostics.fileno(),peer.fileno())]
                for target,source in enumerate(inherited):
                    os.dup2(source,target,inheritable=True)
                if libc.close_range(ctypes.c_uint(4),ctypes.c_uint(-1),ctypes.c_uint(0)):
                    raise OSError(ctypes.get_errno(),"control descriptor closure failed")
                if libc.prctl(38,1,0,0,0):
                    raise OSError(ctypes.get_errno(),"control no_new_privs failed")
                for capability in range(64):
                    if libc.prctl(24,capability,0,0,0) and ctypes.get_errno()!=errno.EINVAL:
                        raise OSError(ctypes.get_errno(),"control capability drop failed")
                os.setgroups([])
                os.setresgid(trusted["gid"],trusted["gid"],trusted["gid"])
                os.setresuid(trusted["uid"],trusted["uid"],trusted["uid"])
                if libc.prctl(1,signal.SIGKILL,0,0,0) or os.getppid()!=parent:
                    raise RuntimeError("qualification controller parent unavailable")
                os.chdir("/")
                resource.setrlimit(resource.RLIMIT_FSIZE,(CONTROL_OUTPUT_LIMIT,CONTROL_OUTPUT_LIMIT))
                node = trusted["controlNode"]
                environment = {**trusted["controlEnvironment"],
                               "WSL_INTEROP":os.environ.get("WSL_INTEROP", "")}
                os.execve(node,[node,trusted["controlEntry"]],environment)
            finally:
                os._exit(125)
        peer.close()
        reaped = False
        try:
            with ExitStack() as stack:
                binding = open_canonical_directory(trusted["stateRoot"])
                stack.callback(os.close, binding)
                info = verify_ready_state_root(binding, trusted)
                libc = ctypes.CDLL(None, use_errno=True)
                if libc.unshare(CLONE_NEWNS) or libc.mount(None, b"/", None, MS_REC | MS_PRIVATE, None):
                    raise OSError(ctypes.get_errno(), "private qualification mount namespace unavailable")
                local_binding = open_canonical_directory(trusted["stateRoot"])
                stack.callback(os.close, local_binding)
                if not os.path.samestat(info, os.fstat(local_binding)):
                    raise ValueError("admitted state root changed during isolation")
                isolated = {**trusted, "fixtureMount": mount_identity(local_binding),
                            "stateRootInode": info.st_ino}
            state = serve_qualification(controller,(child,trusted["uid"],trusted["gid"]),
                partial(open_qualification_scope,trusted=isolated,export_to_host=export_to_host),
                release_worker=True)
            status=wait_for_control_child(child, 5)
            reaped=True
            return read_qualification_receipt(state, status, output)
        finally:
            if not reaped:
                try:
                    os.kill(child,signal.SIGKILL)
                except ProcessLookupError:
                    pass
                wait_for_control_child(child, 5)
