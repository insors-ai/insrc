# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Private readiness handshake for the fixed WSL qualification supervisor."""

import ctypes
import json
import os
import signal
import socket
import struct
import sys
import time


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def receive(peer):
    size = struct.calcsize("3i")
    data, controls, flags, _ = peer.recvmsg(64, socket.CMSG_SPACE(size))
    require(not flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC), "truncated frame")
    require(len(controls) == 1, "missing peer credentials")
    level, kind, credentials = controls[0]
    require(level == socket.SOL_SOCKET and kind == socket.SCM_CREDENTIALS,
            "unexpected peer identity metadata")
    return data, struct.unpack("3i", credentials)


def supervise(uid, gid):
    require(os.getresuid() == (0, 0, 0) and uid > 0 and gid > 0,
            "expected privileged launcher and enrolled non-root identity")
    owner, worker = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    with owner, worker:
        for peer in (owner, worker):
            peer.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
            peer.settimeout(3)
        parent = os.getpid()
        parent_gid = os.getgid()
        child = os.fork()
        if child == 0:
            owner.close()
            try:
                libc = ctypes.CDLL(None, use_errno=True)
                require(libc.prctl(38, 1, 0, 0, 0) == 0, "no_new_privs unavailable")
                with open("/proc/sys/kernel/cap_last_cap", encoding="ascii") as stream:
                    last_capability = int(stream.read(16))
                require(0 <= last_capability < 64, "unsupported capability range")
                for capability in range(last_capability + 1):
                    require(libc.prctl(24, capability, 0, 0, 0) == 0,
                            "cannot drop capability from bounding set")
                os.setgroups([])
                os.setresgid(gid, gid, gid)
                os.setresuid(uid, uid, uid)
                require(libc.prctl(1, signal.SIGKILL, 0, 0, 0) == 0
                        and os.getppid() == parent, "supervisor parent lost")
                challenge, credentials = receive(worker)
                require(credentials == (parent, 0, parent_gid),
                        "unexpected supervisor credentials")
                require(len(challenge) == 32, "invalid readiness challenge")
                worker.sendall(challenge)
                os._exit(0)
            except BaseException:
                os._exit(1)
        worker.close()
        reaped = False
        try:
            challenge = os.urandom(32)
            owner.sendall(challenge)
            response, credentials = receive(owner)
            require(credentials == (child, uid, gid) and response == challenge,
                    "wrong worker credentials or readiness response")
            deadline = time.monotonic() + 3
            while True:
                pid, status = os.waitpid(child, os.WNOHANG)
                if pid:
                    reaped = True
                    require(os.WIFEXITED(status) and os.WEXITSTATUS(status) == 0,
                            "readiness worker failed")
                    break
                require(time.monotonic() < deadline, "readiness worker did not exit")
                time.sleep(0.01)
        finally:
            if not reaped:
                # The direct child cannot be recycled before this owner waits.
                os.kill(child, signal.SIGKILL)
                os.waitpid(child, 0)
    return {"uid": uid, "gid": gid, "peerVerified": True, "childReaped": True}


if __name__ == "__main__":
    require(len(sys.argv) == 3 and all(x.isascii() and x.isdecimal() for x in sys.argv[1:]),
            "expected enrolled UID and GID")
    print(json.dumps(supervise(int(sys.argv[1]), int(sys.argv[2]))))
