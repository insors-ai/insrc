# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Read bounded requests from the dedicated enrolled supervisor child."""

import json
import os
import select
import socket
import struct


MAX_FRAME = 32 * 1024 * 1024
CREDENTIALS = struct.Struct("3i")

def qualification_socketpair():
    controller, child = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
    controller.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
    return controller, child


def receive_request(connection, expected_peer):
    """The root controller creates this stream before spawning its one worker."""
    frame = bytearray()
    while len(frame) <= MAX_FRAME:
        data, messages, flags, _ = connection.recvmsg(65536, socket.CMSG_SPACE(CREDENTIALS.size))
        if not data:
            if frame:
                raise ValueError("truncated qualification request")
            return None
        if flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC) or len(messages) != 1:
            raise ValueError("qualification request credentials missing or truncated")
        level, kind, raw = messages[0]
        if (level != socket.SOL_SOCKET or kind != socket.SCM_CREDENTIALS
                or CREDENTIALS.unpack(raw) != expected_peer):
            raise ValueError("qualification request came from a different process")
        frame.extend(data)
        newline = frame.find(b"\n")
        if newline != -1:
            if newline != len(frame) - 1 or len(frame) > MAX_FRAME:
                raise ValueError("qualification requests must be serialized")
            return json.loads(frame[:-1])
    raise ValueError("qualification request exceeds budget")


def serve_qualification(connection, expected_peer, open_scope, *, release_worker=False):
    """Serve one authenticated invocation, with no reconnect or retry authority.

    open_scope is the fixed privileged composition of the exact signed harness.
    It returns an owned context manager holding its protected view, original
    fixture and exporter connection for the whole run.
    """
    connection.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
    connection.settimeout(180)
    disconnected = select.POLLHUP | select.POLLRDHUP | select.POLLERR | select.POLLNVAL
    poller = select.poll()
    poller.register(connection, disconnected)
    peer_pidfd = os.pidfd_open(expected_peer[0])

    def require_live_peer():
        if poller.poll(0):
            raise ValueError("qualification control peer disconnected")

    def confirm_export_authority():
        require_live_peer()
        connection.sendall(json.dumps(
            {"version":1,"sequence":sequence,"status":"confirm-export-authority"}
        ).encode()+b"\n")
        confirmed = receive_request(connection, expected_peer)
        if (not isinstance(confirmed,dict)
                or set(confirmed) != {"version","sequence","command","value"}
                or confirmed["version"] != 1 or confirmed["sequence"] != sequence
                or confirmed["command"] != "confirm-export-authority"
                or type(confirmed["value"]) is not int):
            raise ValueError("post-export qualification authority unavailable")
        require_live_peer()
        return confirmed["value"]

    sequence = 0
    state = "initial"
    scope = None
    lifetime = None
    try:
        poller.register(peer_pidfd, select.POLLIN | disconnected)
        if release_worker:
            require_live_peer()
            connection.sendall(b"\x01")
        while True:
            request = receive_request(connection, expected_peer)
            if request is None:
                return state
            if (not isinstance(request, dict) or set(request) != {"version", "sequence", "command", "value"}
                    or type(request["version"]) is not int or request["version"] != 1
                    or type(request["sequence"]) is not int or request["sequence"] != sequence + 1
                    or not isinstance(request["value"], dict)):
                raise ValueError("invalid qualification request")
            sequence = request["sequence"]
            command, value = request["command"], request["value"]
            try:
                require_live_peer()
                if command == "open" and state == "initial":
                    opening = open_scope(value)
                    scope = opening.__enter__()
                    lifetime = opening
                    result = scope.observation()
                    state = "running"
                elif command == "recheck" and state == "running":
                    result = scope.recheck(value)
                elif command == "case" and state == "running":
                    result = scope.run_case(value)
                elif command == "close-actors" and state == "running":
                    result = scope.close_actors(value)
                    state = "actors-closed"
                elif command == "settle" and state == "actors-closed":
                    state = "settling"
                    result = scope.settle(value, require_live_peer, confirm_export_authority)
                else:
                    raise ValueError("qualification request violates run order")
                response = {"version":1,"sequence":sequence,"status":"ok","result":result}
                encoded = json.dumps(response, separators=(",", ":")).encode() + b"\n"
                if len(encoded) > MAX_FRAME:
                    raise ValueError("qualification response exceeds budget")
                connection.sendall(encoded)
                if state == "settling":
                    scope.finish_settlement()
                    closing = lifetime
                    lifetime = None
                    closing.__exit__(None, None, None)
                    state = "settled"
            except (OSError, ValueError, RuntimeError):
                # Do not expose arbitrary exceptions from native or secret actors.
                connection.sendall(json.dumps(
                    {"version":1,"sequence":sequence,"status":"unavailable"}
                ).encode()+b"\n")
                raise
    finally:
        try:
            if lifetime is not None:
                lifetime.__exit__(None, None, None)
        finally:
            os.close(peer_pidfd)
