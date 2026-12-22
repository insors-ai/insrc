# Copyright (c) Procix Software India. Licensed under the MIT License.
"""The fixed launch boundary for the projected WSL qualification case owner."""

import ctypes
import json
import os
import resource
import stat
import tempfile


CLONE_NEWNS = 0x00020000
CLONE_NEWPID = 0x20000000
MS_NOSUID, MS_NODEV, MS_NOEXEC, MS_REC, MS_PRIVATE = 2, 4, 8, 0x4000, 0x40000

CASE_OWNER = "/harness/scripts/__tests__/fixtures/wsl-native-case-owner.py"
CASE_NODE = "/runtime/bin/node"
CASE_PYTHON = "/usr/bin/python3"
MAX_RECEIPT = 256 * 1024


def enter_case_pid_namespace(view, uid, gid):
    """Trusted pre-exec code. The eventual case starts as PID 1 with private proc."""
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.unshare(CLONE_NEWNS | CLONE_NEWPID):
        raise OSError(ctypes.get_errno(), "private case namespaces unavailable")
    if libc.mount(None, b"/", None, MS_REC | MS_PRIVATE, None):
        raise OSError(ctypes.get_errno(), "case mount propagation isolation unavailable")
    child = os.fork()
    if child:
        _, status = os.waitpid(child, 0)
        os._exit(0 if status == 0 else 1)
    proc = os.fsencode(view + "/proc")
    if libc.mount(b"proc", proc, b"proc", MS_NODEV | MS_NOSUID | MS_NOEXEC, None):
        raise OSError(ctypes.get_errno(), "private case proc unavailable")
    enter_protected_projection(view, uid, gid)


def run_native_case_in_view(view, fixture_root, definition, native_pins, worker_digest,
                            image_set, uid, gid):
    """Run a fixed case from an admitted plan in a dedicated tracer subprocess.

    The verified projection contains the measured runtime, harness and platform
    baseline. The caller supplies the descriptor that it retains for this run.
    The helper routines are loaded by the fixed supervisor bootstrap.
    """
    case_id = definition["id"]
    if not isinstance(case_id, str) or not case_id or not all(
        character in "abcdefghijklmnopqrstuvwxyz0123456789-_" for character in case_id
    ):
        raise ValueError("invalid projected native case identity")
    os.mkdir(case_id, 0o700, dir_fd=fixture_root)
    case = os.open(case_id, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fixture_root)
    try:
        if not stat.S_ISDIR(os.fstat(case).st_mode):
            raise ValueError("invalid projected native case directory")
        os.fchown(case, uid, gid)
    finally:
        os.close(case)
    directory = f"/fixtures/{case_id}"
    payload = json.dumps({
        "node": CASE_NODE, "candidate": "/candidate", "directory": directory,
        "definition": definition, "nativePins": native_pins, "workerSha256": worker_digest,
    }, separators=(",", ":")).encode()
    if not 0 < len(payload) <= 32768:
        raise ValueError("projected native case input exceeds bound")

    with tempfile.TemporaryFile() as input_file, tempfile.TemporaryFile() as output_file:
        with tempfile.TemporaryFile() as errors_file, tempfile.TemporaryFile() as trace_file:
            input_file.write(payload)
            input_file.seek(0)

            def execute():
                os.dup2(input_file.fileno(), 0)
                os.dup2(output_file.fileno(), 1)
                os.dup2(errors_file.fileno(), 2)
                resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_RECEIPT, MAX_RECEIPT))
                enter_case_pid_namespace(view, uid, gid)
                os.chdir(directory)
                os.execve(CASE_PYTHON, [CASE_PYTHON, "-I", "-S", "-B", CASE_OWNER],
                          {"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"})

            tracer = os.fork()
            if tracer == 0:
                try:
                    traced = trace_forked_case(execute, image_set, timeout=45,
                                               has_setup_parent=True)
                    result = json.dumps(traced, separators=(",", ":")).encode()
                    if len(result) > MAX_RECEIPT:
                        os._exit(2)
                    trace_file.write(result)
                    trace_file.flush()
                except BaseException:
                    os._exit(2)
                os._exit(0)
            _, status = os.waitpid(tracer, 0)
            if status != 0:
                raise ValueError("projected native trace failed or did not prove closure")
            trace_file.seek(0)
            output_file.seek(0)
            trace = json.loads(trace_file.read(MAX_RECEIPT + 1))
            result = json.loads(output_file.read(MAX_RECEIPT + 1))
    if (trace.get("kernelNoChildren") is not True or result.get("kernelNoChildren") is not True
            or result.get("actorsClosed") is not True):
        raise ValueError("projected native actors did not prove closure")
    observation = result["observed"]
    if observation.get("id") != case_id or observation.get("operation") != definition["operation"]:
        raise ValueError("projected native case result mismatch")
    return {**observation, "images": trace["actors"], "actorsClosed": True,
            "kernelNoChildren": True, "logs": result["logs"]}
