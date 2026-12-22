/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('./fixtures/wsl-qualification-images.py', import.meta.url));
const tracer = fileURLToPath(new URL('./fixtures/wsl-qualification-trace.py', import.meta.url));

test('Executable image observations bind actual mapping identities to retained material', {
	skip: process.platform !== 'linux',
}, () => {
	const probe = String.raw`
import hashlib
import mmap
import os
import runpy
import sys
import tempfile
from pathlib import Path

image_set = runpy.run_path(sys.argv[1])["ProtectedImageSet"]
with tempfile.TemporaryDirectory() as directory:
    target = Path(directory) / "readonly-image"
    data = bytes(4096)
    target.write_bytes(data)
    target.chmod(0o444)
    digest = hashlib.sha256(data).hexdigest()
    with target.open("rb") as image:
        measured = image_set([(image.fileno(), "fixture/image", digest)])
        with mmap.mmap(image.fileno(), len(data), prot=mmap.PROT_READ | mmap.PROT_EXEC):
            row, = (line for line in Path("/proc/self/maps").read_text().splitlines()
                    if line.endswith(str(target)))
            assert measured.check_maps(row)["images"] == [{"path":"fixture/image","sha256":digest}]
            assert measured.check_maps(row.replace(str(target), "/displayed/alias"))["images"]
            for rejected in (row.replace("r-xs","rwxs"), row+" (deleted)"):
                try:
                    measured.check_maps(rejected)
                except ValueError:
                    pass
                else:
                    raise AssertionError("unexpected executable mapping accepted")
            foreign = image_set([])
            try:
                foreign.check_maps(row)
            except ValueError as error:
                assert "unmeasured executable image identity" in str(error)
            else:
                raise AssertionError("unmeasured image accepted")
        measured.close()
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, helper], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});

test('Owned trace observes an executable before a short-lived child exits', {
	skip: process.platform !== 'linux' || process.arch !== 'x64',
}, () => {
	const probe = String.raw`
import hashlib
import os
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path

image_set = runpy.run_path(sys.argv[1])["ProtectedImageSet"]
trace = runpy.run_path(sys.argv[2])["trace_forked_case"]
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    binary = root / "exit"
    assembly = root / "exit.s"
    assembly.write_text(".global _start\n.text\n_start:\n mov $60,%rax\n xor %rdi,%rdi\n syscall\n")
    subprocess.run(("/usr/bin/as", "-o", str(root / "exit.o"), str(assembly)), check=True)
    subprocess.run(("/usr/bin/ld", "-o", str(binary), str(root / "exit.o")), check=True)
    binary.chmod(0o555)
    digest = hashlib.sha256(binary.read_bytes()).hexdigest()
    with binary.open("rb") as blob:
        images = image_set([(blob.fileno(), "fixture/exit", digest)])
    try:
        receipt = trace(lambda: os.execv(binary, [binary]), images, timeout=5)
        assert receipt["kernelNoChildren"]
        actor, = receipt["actors"]
        assert actor["exitCode"] == 0
        assert actor["images"] == [{"path":"fixture/exit","sha256":digest}]
    finally:
        images.close()
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, helper, tracer], {
		encoding: 'utf8', timeout: 12_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});
