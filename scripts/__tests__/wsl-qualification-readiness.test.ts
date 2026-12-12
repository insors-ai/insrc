/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('Qualification launch binds current readiness and bounds control child reaping', {
	skip: process.platform !== 'linux',
}, () => {
	const program = String.raw`
import os
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

helpers = {}
for module in ("projection", "disposal", "scope", "control-launch"):
    file = Path(sys.argv[1]) / f"wsl-qualification-{module}.py"
    exec(compile(file.read_bytes(), str(file), "exec"), helpers)

with tempfile.TemporaryDirectory(dir=".insrc/tmp") as folder:
    state = str(Path(folder).resolve())
    info = os.stat(state)
    filesystem = " ".join(subprocess.check_output(
        ["/usr/bin/findmnt", "--target", state, "--noheadings", "--output", "FSTYPE,UUID,ID"],
        text=True).split())
    kind, uuid, mount_id = filesystem.split()
    assert kind == "ext4"
    trusted = {
        "context": {"binding": {"distributionName": "Ubuntu-24.04", "stateRoot": state,
                                "linuxUid": info.st_uid}},
        "uid": info.st_uid, "gid": info.st_gid, "stateRoot": state,
        "filesystemUuid": uuid, "fixtureMount": [info.st_dev, int(mount_id)],
    }
    ready = {
        "domain": "insrc-wsl-qualification-readiness-v1", "distro": "Ubuntu-24.04",
        "uid": info.st_uid, "gid": info.st_gid, "stateRoot": state, "filesystemUuid": uuid,
        "stateRootIdentity": f"{info.st_uid}:{stat.S_IMODE(info.st_mode):o}:directory:{info.st_dev}:{info.st_ino}",
        "stateRootMount": filesystem, "privateMountAndPidNamespace": True,
    }
    helpers["require_invocation_readiness"](trusted, ready)
    for field, offered in (("uid", info.st_uid+1), ("stateRootIdentity", "replaced"),
                           ("filesystemUuid", "wrong"), ("privateMountAndPidNamespace", False)):
        try:
            helpers["require_invocation_readiness"](trusted, {**ready, field: offered})
        except ValueError as error:
            assert str(error) == "readiness does not match the admitted invocation"
        else:
            raise AssertionError(f"mismatched {field} was accepted")

child = os.fork()
if child == 0:
    time.sleep(10)
    os._exit(0)
try:
    helpers["wait_for_control_child"](child, 0.05)
except TimeoutError:
    os.kill(child, signal.SIGKILL)
    assert os.WIFSIGNALED(helpers["wait_for_control_child"](child, 3))
else:
    raise AssertionError("running child was reported closed")
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', program, 'scripts/__tests__/fixtures'], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});
