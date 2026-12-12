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
import os
import runpy
import sys
import tempfile
from unittest.mock import patch
from pathlib import Path

authority = runpy.run_path(sys.argv[1])["LiveFixtureDisposal"]
for scenario in ("complete", "wrong-export", "lost-export", "changed-parent", "changed-run-after-ack",
                 "closure-unavailable", "unexpected-link", "partial"):
    with tempfile.TemporaryDirectory() as temporary:
        base = Path(temporary)
        binding, quarantine = base / "binding", base / "quarantine"
        run = binding / "runs" / "original"
        run.mkdir(parents=True, mode=0o700)
        quarantine.mkdir(mode=0o700)
        (run / "fixture").write_text("owned data")
        if scenario == "partial":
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
            if scenario == "partial":
                unlink = os.unlink
                removed = []
                def interrupted(name, *, dir_fd):
                    if removed:
                        raise OSError("fixture removal interrupted")
                    unlink(name, dir_fd=dir_fd)
                    removed.append(name)
                with patch.object(os, "unlink", interrupted):
                    receipt = owner.dispose(b'{"run":"original"}', export, verify)
            else:
                receipt = owner.dispose(b'{"run":"original"}', export, verify)
            assert events[0] == "recheck"
            assert unrelated.read_text() == "preserve"
            if scenario == "complete":
                assert receipt == {"deletionConfirmed": True, "removedEntries": 2}
                assert events == ["recheck", "export", "recheck"]
                assert not run.exists() and not list(quarantine.iterdir())
            elif scenario == "partial":
                assert receipt["deletionConfirmed"] is False
                assert receipt["removedEntries"] == 1
                assert receipt["disposition"] == "partial"
                retained = quarantine / receipt["quarantineName"]
                assert {path.name for path in retained.iterdir()} == {"fixture", "second"} - set(removed)
            else:
                assert not receipt["deletionConfirmed"] and receipt["removedEntries"] == 0
                if scenario == "changed-run-after-ack":
                    assert (run / "replacement").read_text() == "preserve"
                    assert (run.with_name("original-retained") / "fixture").exists()
                elif scenario == "changed-parent":
                    assert (run / "replacement").read_text() == "preserve"
                    assert (binding / "original-parent" / "original" / "fixture").exists()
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
import runpy
import sys
from contextlib import contextmanager

module = runpy.run_path(sys.argv[1])
for scenario in ("success", "wrong-peer", "premature-settle"):
    server, client = module["qualification_socketpair"]()
    child = os.fork()
    if child == 0:
        server.close()
        try:
            commands = (["open", "case", "close-actors", "settle"]
                        if scenario == "success" else ["settle"])
            for sequence, command in enumerate(commands, 1):
                client.sendall(json.dumps({
                    "version":1,"sequence":sequence,"command":command,"value":{}
                }).encode() + b"\n")
                if scenario == "wrong-peer":
                    break
                response = json.loads(client.makefile("rb").readline())
                assert response["sequence"] == sequence
                assert response["status"] == ("ok" if scenario=="success" else "unavailable")
        except BaseException:
            os._exit(1)
        finally:
            client.close()
        os._exit(0)

    client.close()
    events = []
    class Scope:
        def observation(self):events.append("open")
        def run_case(self,value):events.append("case")
        def close_actors(self,value):events.append("actors-closed")
        def settle(self,value):events.append("settle")
    @contextmanager
    def open_scope(value):
        try:
            yield Scope()
        finally:
            events.append("released")
    with server:
        try:
            expected = child if scenario != "wrong-peer" else os.getpid()
            state = module["serve_qualification"](server, (expected,os.getuid(),os.getgid()),open_scope)
            assert scenario == "success" and state == "settled"
            assert events == ["open","case","actors-closed","settle","released"]
        except ValueError:
            assert scenario != "success" and not events
    assert os.waitpid(child,0) == (child,0)
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, channel], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});
