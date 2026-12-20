# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Trace only a dedicated supervisor's forked case actors, never attach by PID."""

import ctypes
import os
import signal
import struct
import time
from collections import deque


TRACEME, SYSCALL, SETOPTIONS = 0, 24, 0x4200
GETEVENTMSG, GET_SYSCALL_INFO = 0x4201, 0x420e
WAIT_ALL = 0x40000000
SYS_STOP = signal.SIGTRAP | 0x80
FORK_EVENTS = {1, 2, 3}
EXEC_EVENT, EXIT_EVENT = 4, 6
OPTIONS = 0x10005f  # EXITKILL, TRACEEXIT, TRACEEXEC, TRACECLONE, TRACEVFORK, TRACEFORK, TRACESYSGOOD
ADDRESS_SPACE_CHANGES = {9, 10, 11, 25, 30, 59, 67, 216, 322, 329}
X86_64 = 0xc000003e
MAX_EVENTS, MAX_ACTORS, MAX_MAPS_BYTES = 1_000_000, 256, 4 * 1024 ** 2


def ptrace(request, pid=0, address=0, data=0):
    libc = ctypes.CDLL(None, use_errno=True)
    operation = libc.ptrace
    operation.restype = ctypes.c_long
    result = operation(request, pid, ctypes.c_void_p(address), ctypes.c_void_p(data))
    if result == -1:
        raise OSError(ctypes.get_errno(), "owned ptrace operation failed")
    return result


def syscall(pid):
    buffer = ctypes.create_string_buffer(128)
    size = ptrace(GET_SYSCALL_INFO, pid, len(buffer), ctypes.addressof(buffer))
    if size < 24 or struct.unpack_from("<I", buffer, 4)[0] != X86_64:
        raise ValueError("unexpected traced syscall architecture")
    phase = buffer.raw[0]
    number = struct.unpack_from("<Q", buffer, 24)[0] if phase == 1 and size >= 32 else None
    if (phase == 1 and (number is None or number & 0x40000000)) or phase not in (1, 2):
        raise ValueError("unrecognized traced syscall stop")
    return phase, number


def event_message(pid):
    value = ctypes.c_ulong()
    ptrace(GETEVENTMSG, pid, data=ctypes.addressof(value))
    return value.value


def trace_forked_case(enter_and_execute, images, timeout=30, has_setup_parent=False):
    """Private subprocess entry. The trusted callback enters the closed root and execs."""
    root = os.fork()
    if root == 0:
        try:
            ptrace(TRACEME)
            os.kill(os.getpid(), signal.SIGSTOP)
            enter_and_execute()
        finally:
            os._exit(125)
    known = {root}
    reaped = set()
    awaiting_exit = set()
    ready = set()
    dispositions = {}
    observed = {}
    pending = deque()
    early_stops = {}
    transition = None
    deadline = time.monotonic() + timeout

    def snapshot(pid):
        with open(f"/proc/{pid}/maps", encoding="utf-8", errors="strict") as stream:
            report = images.check_maps(stream.read(MAX_MAPS_BYTES + 1))
        value = observed.setdefault(pid, {"images": {}, "maximumAnonymousExecutableRanges": 0})
        for image in report["images"]:
            value["images"][image["path"]] = image
        value["maximumAnonymousExecutableRanges"] = max(
            value["maximumAnonymousExecutableRanges"], report["anonymousExecutableRanges"]
        )

    def resume(pid, delivered=0):
        try:
            ptrace(SYSCALL, pid, data=delivered)
        except ProcessLookupError:
            # A process-wide signal can end a stopped thread before ptrace
            # resumes it. Its final wait status still owns the closure proof.
            awaiting_exit.add(pid)
            return False
        return True

    # Observe child changes without sleeping after each syscall stop. Blocking
    # SIGCHLD before the first waitpid closes the race between the waitpid
    # probe and the signal wait. Only the tracer changes its signal mask.
    child_signal = {signal.SIGCHLD}
    previous_mask = signal.pthread_sigmask(signal.SIG_BLOCK, child_signal)
    try:
        for _ in range(MAX_EVENTS):
            if time.monotonic() >= deadline:
                raise TimeoutError("owned image observation timed out")
            try:
                pid, status = os.waitpid(-1, WAIT_ALL | os.WNOHANG)
            except ChildProcessError:
                if known != reaped or awaiting_exit or early_stops or pending or transition is not None:
                    raise ValueError("owned trace ended without complete closure")
                if (dispositions.get(root) != 0 or not observed
                        or (root not in observed and not has_setup_parent)):
                    raise ValueError("owned entry did not exec and complete")
                return {"kernelNoChildren": True, "actors": [
                    {"pid": actor, "exitCode": dispositions[actor],
                     "images": list(record["images"].values()),
                     "maximumAnonymousExecutableRanges": record["maximumAnonymousExecutableRanges"]}
                    for actor, record in observed.items()
                ]}
            if pid == 0:
                remaining = deadline - time.monotonic()
                if remaining <= 0 or signal.sigtimedwait(child_signal, remaining) is None:
                    raise TimeoutError("owned image observation timed out")
                continue
            if pid not in known:
                if not os.WIFSTOPPED(status) or os.WSTOPSIG(status) != signal.SIGSTOP or pid in early_stops:
                    raise ValueError("unrecognized owned trace actor")
                early_stops[pid] = status
                continue
            if os.WIFEXITED(status) or os.WIFSIGNALED(status):
                reaped.add(pid)
                awaiting_exit.discard(pid)
                if pid in pending:
                    pending.remove(pid)
                dispositions[pid] = os.waitstatus_to_exitcode(status)
                if transition == pid:
                    transition = None
            elif os.WIFSTOPPED(status):
                stop, event = os.WSTOPSIG(status), status >> 16
                if pid in awaiting_exit and event != EXIT_EVENT:
                    raise ValueError("lost trace stop was not followed by exit")
                if pid == root and pid not in ready:
                    if stop != signal.SIGSTOP:
                        raise ValueError("owned launcher missed its initial trace stop")
                    ptrace(SETOPTIONS, pid, data=OPTIONS)
                    ready.add(pid)
                    resume(pid)
                elif event in FORK_EVENTS:
                    child = event_message(pid)
                    if child in known or len(known) >= MAX_ACTORS:
                        raise ValueError("owned trace actor bound or identity changed")
                    known.add(child)
                    if pid in observed:
                        observed[child] = {"images": {}, "maximumAnonymousExecutableRanges": 0}
                    if child in early_stops:
                        del early_stops[child]
                        if child in observed:
                            snapshot(child)
                        resume(child)
                    resume(pid)
                elif event == EXEC_EVENT:
                    if event_message(pid) != pid:
                        raise ValueError("owned actor changed thread identity during exec")
                    snapshot(pid)
                    resume(pid)
                elif event == EXIT_EVENT:
                    resume(pid)
                elif stop == SYS_STOP:
                    try:
                        phase, number = syscall(pid)
                    except ProcessLookupError:
                        if transition == pid:
                            raise ValueError("owned actor exited during an unverified mapping change")
                        awaiting_exit.add(pid)
                        continue
                    if phase == 1 and number in ADDRESS_SPACE_CHANGES:
                        if transition is None:
                            if resume(pid):
                                transition = pid
                        else:
                            pending.append(pid)
                    else:
                        if phase == 2 and transition == pid:
                            if pid in observed:
                                snapshot(pid)
                            transition = None
                        resume(pid)
                elif stop == signal.SIGSTOP and pid != root and pid not in ready:
                    ready.add(pid)
                    if pid in observed:
                        snapshot(pid)
                    resume(pid)
                else:
                    resume(pid, stop)
            else:
                raise ValueError("unexpected owned trace wait status")
            while transition is None and pending:
                waiting = pending.popleft()
                if resume(waiting):
                    transition = waiting
        raise ValueError("owned trace event budget exceeded")
    finally:
        # Any still-traced task belongs to this dedicated fork tree. EXITKILL
        # remains in force if the supervisor itself cannot finish cleanup.
        try:
            for pid in (known | early_stops.keys()) - reaped:
                try:
                    os.kill(pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
        finally:
            signal.pthread_sigmask(signal.SIG_SETMASK, previous_mask)
