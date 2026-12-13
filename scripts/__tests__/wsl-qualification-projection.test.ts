/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('./fixtures/wsl-qualification-projection.py', import.meta.url));

test('Qualification projection uses fresh verified backing files and refuses changed source', {
	skip: process.platform !== 'linux',
}, () => {
	const probe = String.raw`
import hashlib
import os
import sys
import tempfile
from pathlib import Path

helpers = {}
projection = Path(sys.argv[1])
for fixture in (projection, projection.with_name("wsl-qualification-disposal.py")):
    exec(compile(fixture.read_bytes(), str(fixture), "exec"), helpers)
project = helpers["project_regular_file"]
project_tree = helpers["project_candidate_tree"]
project_runtime = helpers["project_official_runtime"]
verify_tree = helpers["verify_protected_tree"]
watch_source = helpers["watch_projection_source"]
with tempfile.TemporaryDirectory() as temporary:
    root = Path(temporary)
    source = root / "source"
    target = root / "target"
    source.mkdir()
    target.mkdir()
    original = source / "helper"
    frozen = target / "helper"
    original.write_bytes(b"admitted fixture bytes")
    row = {"path": "helper", "kind": "file", "mode": 0o755,
           "sha256": hashlib.sha256(original.read_bytes()).hexdigest()}
    src_fd = os.open(source, os.O_RDONLY | os.O_DIRECTORY)
    dst_fd = os.open(target, os.O_RDONLY | os.O_DIRECTORY)
    try:
        with original.open("r+b") as existing_writer:
            size, identity = project(src_fd, dst_fd, row)
            assert size == len(b"admitted fixture bytes")
            assert identity["inode"] == frozen.stat().st_ino
            assert os.stat(original).st_ino != frozen.stat().st_ino
            existing_writer.write(b"changed!")
            existing_writer.flush()
            assert frozen.read_bytes() == b"admitted fixture bytes"
        assert frozen.stat().st_mode & 0o777 == 0o555
        frozen.unlink()
        try:
            project(src_fd, dst_fd, row)
        except ValueError as error:
            assert str(error) == "projection digest mismatch"
        else:
            raise AssertionError("changed source was accepted")
        frozen.unlink()
        original.write_bytes(b"admitted fixture bytes")
        (source / "alias").symlink_to("helper")
        (source / "hard").hardlink_to(original)
        projected = project_tree(src_fd, dst_fd, [
            {"path": "alias", "kind": "link", "target": "helper"},
            row,
            {**row, "path": "hard", "hardlinkTo": "helper"},
        ])
        assert len(projected) == 3
        assert (target / "alias").read_bytes() == original.read_bytes()
        assert (target / "hard").stat().st_ino == frozen.stat().st_ino
        assert frozen.stat().st_ino != original.stat().st_ino
        verify_tree(dst_fd, projected)
        frozen.chmod(0o755)
        frozen.write_bytes(b"unexpected fixture bytes")
        frozen.chmod(0o555)
        try:
            verify_tree(dst_fd, projected)
        except ValueError as error:
            assert "file bytes differ" in str(error)
        else:
            raise AssertionError("changed bytes at the same projected inode were accepted")
        frozen.chmod(0o755)
        frozen.write_bytes(b"admitted fixture bytes")
        frozen.chmod(0o555)
        (target / "alias").unlink()
        (target / "alias").symlink_to("hard")
        try:
            verify_tree(dst_fd, projected)
        except ValueError as error:
            assert "link target differs" in str(error)
        else:
            raise AssertionError("changed link topology was accepted")
        with watch_source(src_fd, [row], baseline=True) as baseline_unchanged:
            (source / "unrelated").write_bytes(b"outside the measured baseline")
            baseline_unchanged()
            original.write_bytes(b"changed measured asset")
            original.write_bytes(b"admitted fixture bytes")
            try:
                baseline_unchanged()
            except ValueError as error:
                assert "measured platform baseline source changed" in str(error)
            else:
                raise AssertionError("changed measured baseline asset was accepted")
        with watch_source(src_fd, [row]) as unchanged:
            unchanged()
            original.write_bytes(b"changed")
            original.write_bytes(b"admitted fixture bytes")
            for _ in range(2):
                try:
                    unchanged()
                except ValueError as error:
                    assert "source changed" in str(error)
                else:
                    raise AssertionError("restored mutation was accepted")
        with watch_source(src_fd, [row], source_path=str(source)) as unchanged:
            (root / "unrelated-sibling").mkdir()
            unchanged()
            moved = root.with_name(root.name + "-moved")
            root.rename(moved)
            root.mkdir()
            root.rmdir()
            moved.rename(root)
            try:
                unchanged()
            except ValueError as error:
                assert "source changed" in str(error)
            else:
                raise AssertionError("restored ancestor replacement was accepted")
        for item in target.iterdir():
            item.unlink()
        (source / "outside").symlink_to("../sentinel")
        try:
            project_tree(src_fd, dst_fd, [
                {"path": "outside", "kind": "link", "target": "../sentinel"},
            ])
        except ValueError as error:
            assert str(error) == "invalid projection symlink"
        else:
            raise AssertionError("external link was accepted")
        assert not list(target.iterdir())
        runtime = project_runtime(src_fd, dst_fd, [
            ["alias", "link", "helper"],
            ["helper", "file", 0o100, row["sha256"]],
        ])
        assert len(runtime) == 2
        assert (target / "alias").read_bytes() == original.read_bytes()
        assert frozen.stat().st_mode & 0o777 == 0o555
    finally:
        os.close(dst_fd)
        os.close(src_fd)
`;
	const result = spawnSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', probe, helper], {
		encoding: 'utf8', timeout: 10_000, maxBuffer: 8192,
	});
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
});
