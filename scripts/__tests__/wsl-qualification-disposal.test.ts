/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('./fixtures/wsl-qualification-disposal.py', import.meta.url));
const channel = fileURLToPath(new URL('./fixtures/wsl-qualification-channel.py', import.meta.url));

test('Live fixture disposal requires the original identity and exact export acknowledgement', {
	skip: process.platform !== 'linux',
}, () => {
	const probe = String.raw`
import hashlib
import json
import os
import runpy
import stat
import sys
import tempfile
import time
from unittest.mock import patch
from pathlib import Path

disposal_helpers = runpy.run_path(sys.argv[1])
authority = disposal_helpers["LiveFixtureDisposal"]
for scenario in ("complete", "wrong-export", "lost-export", "changed-parent", "changed-run-after-ack",
                 "closure-unavailable", "unexpected-link", "partial", "signal-after-unlink", "parent-after-move", "signal-after-rename", "replacement-at-rename", "late-peer-loss"):
    with tempfile.TemporaryDirectory() as temporary:
        base = Path(temporary)
        binding, quarantine = base / "binding", base / "quarantine"
        run = binding / "runs" / "original"
        run.mkdir(parents=True, mode=0o700)
        quarantine.mkdir(mode=0o700)
        (run / "fixture").write_text("owned data")
        if scenario in ("partial", "signal-after-unlink", "parent-after-move"):
            (run / "second").write_text("second owned entry")
        unrelated = base / "unrelated"
        unrelated.write_text("preserve")
        binding_fd = os.open(binding, os.O_DIRECTORY)
        quarantine_fd = os.open(quarantine, os.O_DIRECTORY)
        owner = authority(binding_fd, "runs", "original", quarantine_fd)
        os.close(binding_fd)
        os.close(quarantine_fd)
        events = []
        try:
            if scenario == "changed-parent":
                (binding / "runs").rename(binding / "original-parent")
                run.mkdir(parents=True)
                (run / "replacement").write_text("preserve")
            if scenario == "unexpected-link":
                (run / "outside").symlink_to(unrelated)
            def verify():
                events.append("recheck")
                if scenario == "closure-unavailable":
                    raise ValueError("actor closure unavailable")
                if scenario == "late-peer-loss" and owner.progress["disposition"] == "disposed-unconfirmed":
                    raise ValueError("peer lost after root removal")
            def export(evidence):
                events.append("export")
                if scenario == "lost-export":
                    raise OSError("exporter lost before acknowledgement")
                if scenario == "changed-run-after-ack":
                    run.rename(run.with_name("original-retained"))
                    run.mkdir()
                    (run / "replacement").write_text("preserve")
                return ("0" * 64 if scenario == "wrong-export"
                        else hashlib.sha256(evidence).hexdigest())
            if scenario in ("partial", "signal-after-unlink", "parent-after-move"):
                unlink = os.unlink
                removed = []
                def interrupted(name, *, dir_fd):
                    if removed:
                        raise OSError("fixture removal interrupted")
                    unlink(name, dir_fd=dir_fd)
                    removed.append(name)
                    if scenario == "signal-after-unlink":
                        raise KeyboardInterrupt()
                    if scenario == "parent-after-move":
                        (binding / "runs").rename(binding / "original-parent")
                        (binding / "runs").mkdir()
                        (binding / "runs" / "replacement").write_text("preserve")
                with patch.object(os, "unlink", interrupted):
                    receipt = owner.dispose(b'{"run":"original"}', export, verify)
            elif scenario in ("signal-after-rename", "replacement-at-rename"):
                globals = owner.dispose.__func__.__globals__
                rename = globals["move_without_replacement"]
                def interrupted_rename(*args):
                    if scenario == "replacement-at-rename":
                        run.rename(run.with_name("original-retained"))
                        run.mkdir()
                        (run / "replacement").write_text("preserve")
                    rename(*args)
                    if scenario == "signal-after-rename":
                        raise KeyboardInterrupt()
                with patch.dict(globals, {"move_without_replacement": interrupted_rename}):
                    receipt = owner.dispose(b'{"run":"original"}', export, verify)
            else:
                receipt = owner.dispose(b'{"run":"original"}', export, verify)
            assert events[0] == "recheck"
            assert unrelated.read_text() == "preserve"
            if scenario == "complete":
                assert receipt == {"deletionConfirmed": True, "removedEntries": 2}
                assert events == ["recheck", "export", "recheck", "recheck", "recheck", "recheck", "recheck"]
                assert not run.exists() and not list(quarantine.iterdir())
            elif scenario == "late-peer-loss":
                assert receipt["deletionConfirmed"] is False and receipt["removedEntries"] == 2
                assert receipt["disposition"] == "disposed-unconfirmed"
            elif scenario in ("partial", "signal-after-unlink", "parent-after-move"):
                assert receipt["deletionConfirmed"] is False
                assert receipt["removedEntries"] == 1
                assert receipt["disposition"] == "partial"
                retained = quarantine / receipt["quarantineName"]
                assert {path.name for path in retained.iterdir()} == {"fixture", "second"} - set(removed)
                if scenario == "parent-after-move":
                    assert (binding / "runs" / "replacement").read_text() == "preserve"
            else:
                assert not receipt["deletionConfirmed"] and receipt["removedEntries"] == 0
                if scenario == "changed-run-after-ack":
                    assert (run / "replacement").read_text() == "preserve"
                    assert (run.with_name("original-retained") / "fixture").exists()
                elif scenario == "changed-parent":
                    assert (run / "replacement").read_text() == "preserve"
                    assert (binding / "original-parent" / "original" / "fixture").exists()
                elif scenario == "replacement-at-rename":
                    retained = quarantine / receipt["quarantineName"]
                    assert (retained / "replacement").read_text() == "preserve"
                    assert (run.with_name("original-retained") / "fixture").exists()
                elif scenario == "signal-after-rename":
                    assert not run.exists()
                    assert (quarantine / receipt["quarantineName"] / "fixture").exists()
                elif scenario == "unexpected-link":
                    retained = quarantine / receipt["quarantineName"]
                    assert (retained / "fixture").exists() and (retained / "outside").is_symlink()
                else:
                    assert (run / "fixture").exists() and not list(quarantine.iterdir())
            try:
                owner.dispose(b'{}', export, verify)
            except ValueError as error:
                assert "already settled" in str(error)
            else:
                raise AssertionError("terminal capability reused")
        finally:
            owner.close()

scope_path = Path(sys.argv[1]).with_name("wsl-qualification-scope.py")
namespace = runpy.run_path(str(scope_path), init_globals={
    "WRITE_NEW": os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
    "DIRECTORY": os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
    "components": lambda path: path.split("/"),
    "mount_identity": disposal_helpers["mount_identity"],
    "stat": stat,
})
with tempfile.TemporaryDirectory() as temporary:
    parent = os.open(temporary, os.O_RDONLY | os.O_DIRECTORY)
    try:
        namespace["record_interrupted_disposition"](parent, "setup", None)
        assert json.loads((Path(temporary) / "interrupted-disposition.json").read_text()) == {
            "run":"setup", "disposition":"retained", "removedEntries":0, "deletionConfirmed":False,
        }
    finally:
        os.close(parent)
with tempfile.TemporaryDirectory() as temporary:
    base = Path(temporary)
    run = base / "parent" / "run"
    run.parent.mkdir(mode=0o700)
    run.mkdir(mode=0o700)
    (run / "fixture").write_text("owned")
    quarantine = base / "quarantine"
    quarantine.mkdir(mode=0o700)
    binding_fd = os.open(base, os.O_DIRECTORY)
    quarantine_fd = os.open(quarantine, os.O_DIRECTORY)
    owner = authority(binding_fd, "parent", "run", quarantine_fd)
    os.close(binding_fd)
    os.close(quarantine_fd)
    exported = {}
    def export(stage, run_id, payload):
        exported[stage] = json.loads(payload)
        if stage == "terminal":
            (base / "replacement").mkdir()
            run.parent.rename(base / "retained")
            (base / "replacement").rename(run.parent)
        return hashlib.sha256(payload).hexdigest()
    scope = namespace["QualificationScope"](str(run), {"cases":[]}, owner, "", "", None, None,
        {"stateRoot":str(base),"uid":os.geteuid()}, export, lambda:None, "", [])
    try:
        scope.close_actors({"root":str(run)})
        try:
            scope.settle({"root":str(run),"evidence":"{}","digest":hashlib.sha256(b"{}").hexdigest()},
                         lambda:None, lambda:time.time_ns() // 1_000_000+10000)
        except ValueError as error:
            assert "entry replaced" in str(error)
        else:
            raise AssertionError("terminal scope succeeded after an acknowledged replacement")
        assert exported["terminal"]["settlementPending"] is True
        assert exported["terminal"]["deletionConfirmed"] is False
        scope.record_interruption(owner.parent)
        retained = json.loads((base / "retained" / "interrupted-disposition.json").read_text())
        assert retained["removedEntries"] == 2 and retained["deletionConfirmed"] is False
        pending = json.loads((base / "retained" / "settlement-pending.json").read_text())
        assert pending == retained
        assert not list(run.parent.iterdir())
    finally:
        owner.close()
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, helper], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});

test('Qualification channel binds kernel peer identity and enforces the settlement order', {
	skip: process.platform !== 'linux',
}, () => {
	const probe = String.raw`
import json
import os
import hashlib
import io
import runpy
import sys
from contextlib import contextmanager, redirect_stdout
from unittest.mock import patch

module = runpy.run_path(sys.argv[1])
server, client = module["qualification_socketpair"]()
with server, client:
    with patch.object(os, "pidfd_open", side_effect=OSError("pidfd unavailable")):
        try:
            module["serve_qualification"](server, (os.getpid(), os.getuid(), os.getgid()),
                                          None, release_worker=True)
        except OSError as error:
            assert str(error) == "pidfd unavailable"
        else:
            raise AssertionError("qualification started without a pidfd")
    client.settimeout(0.05)
    try:
        client.recv(1)
    except TimeoutError:
        pass
    else:
        raise AssertionError("worker received a release before pidfd acquisition")

for scenario in ("success", "wrong-peer", "premature-settle", "lost-peer", "held-peer-reference", "dead-peer-before-open"):
    server, client = module["qualification_socketpair"]()
    child = os.fork()
    if child == 0:
        server.close()
        try:
            if scenario == "success":
                assert client.recv(1) == b"\x01"
            commands = (["open", "case", "close-actors", "settle"]
                        if scenario in ("success", "lost-peer", "held-peer-reference") else ["settle"])
            if scenario == "dead-peer-before-open":
                commands = ["open"]
            for sequence, command in enumerate(commands, 1):
                client.sendall(json.dumps({
                    "version":1,"sequence":sequence,"command":command,"value":{}
                }).encode() + b"\n")
                if (scenario in ("wrong-peer", "dead-peer-before-open")
                        or (scenario in ("lost-peer", "held-peer-reference") and command == "settle")):
                    break
                response = json.loads(client.makefile("rb").readline())
                if response["status"] == "confirm-export-authority":
                    assert scenario == "success" and command == "settle"
                    client.sendall(json.dumps({"version":1,"sequence":sequence,
                        "command":"confirm-export-authority","value":10}).encode()+b"\n")
                    response = json.loads(client.makefile("rb").readline())
                assert response["sequence"] == sequence
                assert response["status"] == ("ok" if scenario in ("success", "lost-peer", "held-peer-reference") else "unavailable")
        except BaseException:
            os._exit(1)
        finally:
            client.close()
        os._exit(0)

    if scenario == "dead-peer-before-open":
        os.waitid(os.P_PID, child, os.WEXITED | os.WNOWAIT)
    elif scenario != "held-peer-reference":
        client.close()
    events = []
    class Scope:
        def observation(self):events.append("open")
        def run_case(self,value):events.append("case")
        def close_actors(self,value):events.append("actors-closed")
        def settle(self,value,require_live_peer,confirm_export_authority):
            if scenario in ("lost-peer", "held-peer-reference"):
                import time
                time.sleep(0.05)
            require_live_peer()
            assert confirm_export_authority() == 10
            events.append("settle")
        def finish_settlement(self):events.append("result-delivered")
    @contextmanager
    def open_scope(value):
        try:
            yield Scope()
        finally:
            events.append("released")
    with server:
        try:
            expected = child if scenario != "wrong-peer" else os.getpid()
            state = module["serve_qualification"](server, (expected,os.getuid(),os.getgid()),
                                                  open_scope, release_worker=scenario == "success")
            assert scenario == "success" and state == "settled"
            assert events == ["open","case","actors-closed","settle","result-delivered","released"]
        except (ValueError, BrokenPipeError):
            if scenario in ("lost-peer", "held-peer-reference"):
                assert events == ["open","case","actors-closed","released"]
            else:
                assert scenario != "success" and not events
    client.close()
    assert os.waitpid(child,0) == (child,0)

capsule = runpy.run_path(sys.argv[2])["EPILOGUE"].split('\ntry:\n    trusted["stateRootInode"]', 1)[0]
exports = {}
exec(capsule, exports)
payload = b'{"fixtureDisposition":"retained-for-export"}'
digest = hashlib.sha256(payload).hexdigest()
run = "protected-native-12345678-1234-1234-1234-123456789012"
wrong = "protected-native-22222222-2222-2222-2222-222222222222"
input_before = sys.stdin
for acknowledgement in (f"{wrong}:pre-disposal:{digest}", f"{run}:terminal:{digest}",
                        f"{run}:pre-disposal:{digest}"):
    sys.stdin = io.TextIOWrapper(io.BytesIO((acknowledgement+"\n").encode()))
    output = io.StringIO()
    try:
        with redirect_stdout(output):
            accepted = exports["export_to_windows"]("pre-disposal", run, payload)
        assert acknowledgement == f"{run}:pre-disposal:{digest}" and accepted == digest
    except ValueError as error:
        assert acknowledgement != f"{run}:pre-disposal:{digest}"
        assert "acknowledgement differs" in str(error)
    finally:
        sys.stdin = input_before
    frame = json.loads(output.getvalue())
    assert frame["run"] == run and frame["stage"] == "pre-disposal"
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, channel, 'scripts/prepare-wsl-qualification-capsule.py'], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});
