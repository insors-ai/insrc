/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('./fixtures/wsl-qualification-disposal.py', import.meta.url));

test('Live fixture disposal requires the original identity and exact export acknowledgement', {
	skip: process.platform !== 'linux',
}, () => {
	const probe = String.raw`
import hashlib
import os
import runpy
import sys
import tempfile
from pathlib import Path

authority = runpy.run_path(sys.argv[1])["LiveFixtureDisposal"]
for scenario in ("complete", "wrong-export", "changed-parent", "closure-unavailable", "unexpected-link"):
    with tempfile.TemporaryDirectory() as temporary:
        base = Path(temporary)
        binding, quarantine = base / "binding", base / "quarantine"
        run = binding / "runs" / "original"
        run.mkdir(parents=True, mode=0o700)
        quarantine.mkdir(mode=0o700)
        (run / "fixture").write_text("owned data")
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
                return ("0" * 64 if scenario == "wrong-export"
                        else hashlib.sha256(evidence).hexdigest())
            receipt = owner.dispose(b'{"run":"original"}', export, verify)
            assert events[0] == "recheck"
            assert unrelated.read_text() == "preserve"
            if scenario == "complete":
                assert receipt == {"deletionConfirmed": True, "removedEntries": 2}
                assert events == ["recheck", "export", "recheck"]
                assert not run.exists() and not list(quarantine.iterdir())
            else:
                assert not receipt["deletionConfirmed"] and receipt["removedEntries"] == 0
                if scenario == "changed-parent":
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
