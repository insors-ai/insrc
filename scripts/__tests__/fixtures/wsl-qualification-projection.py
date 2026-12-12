# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Copy verified fixture material through owned directory descriptors.

The supervisor supplies descriptors from the authenticated run and closes all
writers before sealing its execution mount. This module does not grant authority.
"""

import hashlib
import os
import posixpath
import re
import stat
from contextlib import contextmanager


DIRECTORY = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
READ_FILE = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
WRITE_NEW = os.O_WRONLY | os.O_NOFOLLOW | os.O_CREAT | os.O_EXCL | os.O_CLOEXEC
MAX_TREE_BYTES = 16 * 1024 ** 3


def components(path):
    if not isinstance(path, str) or not path or len(os.fsencode(path)) > 4096:
        raise ValueError("invalid projection path")
    parts = path.split("/")
    if any(part in ("", ".", "..") or "\x00" in part for part in parts):
        raise ValueError("invalid projection component")
    return parts


@contextmanager
def parent_descriptor(root, path):
    parts = components(path)
    fd = os.dup(root)
    try:
        for part in parts[:-1]:
            child = os.open(part, DIRECTORY, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd, parts[-1]
    finally:
        os.close(fd)


def identify(fd):
    info = os.fstat(fd)
    return {"device": info.st_dev, "inode": info.st_ino, "mode": stat.S_IMODE(info.st_mode)}


def project_file(source, destination, name, row, byte_budget):
    source_fd = os.open(name, READ_FILE, dir_fd=source)
    try:
        before = os.fstat(source_fd)
        if not stat.S_ISREG(before.st_mode) or before.st_size > byte_budget:
            raise ValueError("projection source is not a bounded regular file")
        if row.get("size", before.st_size) != before.st_size:
            raise ValueError("projection size mismatch")
        output_fd = os.open(name, WRITE_NEW, 0o600, dir_fd=destination)
        try:
            remaining = before.st_size
            digest = hashlib.sha256()
            with os.fdopen(os.dup(output_fd), "wb") as output:
                while remaining:
                    chunk = os.read(source_fd, min(remaining, 256 * 1024))
                    if not chunk:
                        raise ValueError("projection source truncated")
                    output.write(chunk)
                    digest.update(chunk)
                    remaining -= len(chunk)
            after = os.fstat(source_fd)
            if os.read(source_fd, 1) or (
                before.st_size, before.st_mtime_ns, before.st_ctime_ns
            ) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns):
                raise ValueError("projection source changed during copy")
            if digest.hexdigest() != row["sha256"]:
                raise ValueError("projection digest mismatch")
            # Never carry setid bits, write access, ACLs or source capabilities.
            os.fchmod(output_fd, 0o444 | (row["mode"] & 0o111))
            expected_identity = identify(output_fd)
        finally:
            os.close(output_fd)
        readonly_fd = os.open(name, READ_FILE, dir_fd=destination)
        try:
            if identify(readonly_fd) != expected_identity:
                raise ValueError("projection output identity changed")
            with os.fdopen(os.dup(readonly_fd), "rb") as copy:
                if hashlib.file_digest(copy, "sha256").hexdigest() != row["sha256"]:
                    raise ValueError("projection copy verification failed")
        finally:
            os.close(readonly_fd)
        return before.st_size, expected_identity
    finally:
        os.close(source_fd)


def project_regular_file(source_root, destination_root, row, byte_budget=MAX_TREE_BYTES):
    """Project one primary regular-file row. Link topology belongs to the tree owner."""
    if row.get("kind") != "file" or "hardlinkTo" in row:
        raise ValueError("expected a primary regular-file row")
    if not isinstance(row.get("mode"), int) or not 0 <= row["mode"] <= 0o777:
        raise ValueError("invalid projection mode")
    if not re.fullmatch("[a-f0-9]{64}", row.get("sha256", "")):
        raise ValueError("invalid projection digest")
    if not 0 <= byte_budget <= MAX_TREE_BYTES:
        raise ValueError("invalid projection byte budget")
    with parent_descriptor(source_root, row["path"]) as (source, name):
        with parent_descriptor(destination_root, row["path"]) as (destination, _):
            return project_file(source, destination, name, row, byte_budget)


def project_candidate_tree(source_root, destination_root, entries):
    """Materialize a measured candidate under an empty, exclusively owned root."""
    if os.listdir(destination_root):
        raise ValueError("projection destination must be empty")
    if len(entries) > 300_000:
        raise ValueError("projection entry budget exceeded")
    projected = {}
    directories = []
    links = []
    remaining = MAX_TREE_BYTES
    for row in entries:
        path, kind = row["path"], row["kind"]
        parts = components(path)
        parent_path = "/".join(parts[:-1])
        if path in projected or (
            parent_path and projected.get(parent_path, {}).get("kind") != "directory"
        ):
            raise ValueError("duplicate or out-of-order projection entry")
        with parent_descriptor(source_root, path) as (source, name):
            with parent_descriptor(destination_root, path) as (destination, _):
                if kind == "directory":
                    directory = os.open(name, DIRECTORY, dir_fd=source)
                    os.close(directory)
                    os.mkdir(name, 0o700, dir_fd=destination)
                    directories.append(path)
                elif kind == "link":
                    target = row["target"]
                    resolved = posixpath.normpath(posixpath.join(parent_path, target))
                    if (not target or target.startswith("/") or resolved == ".."
                            or resolved.startswith("../")
                            or os.readlink(name, dir_fd=source) != target):
                        raise ValueError("invalid projection symlink")
                    os.symlink(target, name, dir_fd=destination)
                    links.append(path)
                elif kind == "file" and "hardlinkTo" in row:
                    primary = row["hardlinkTo"]
                    original = projected.get(primary, {})
                    if (original.get("kind") != "file" or "hardlinkTo" in original
                            or any(original.get(key) != row.get(key)
                                   for key in ("size", "sha256", "mode"))):
                        raise ValueError("invalid projection hardlink")
                    with parent_descriptor(source_root, primary) as (old_parent, old_name):
                        before = os.stat(old_name, dir_fd=old_parent, follow_symlinks=False)
                        current = os.stat(name, dir_fd=source, follow_symlinks=False)
                        if (not stat.S_ISREG(current.st_mode)
                                or not os.path.samestat(current, before)):
                            raise ValueError("projection source hardlink changed")
                    with parent_descriptor(destination_root, primary) as (old_parent, old_name):
                        os.link(old_name, name, src_dir_fd=old_parent, dst_dir_fd=destination,
                                follow_symlinks=False)
                elif kind == "file":
                    size, identity = project_regular_file(source_root, destination_root, row, remaining)
                    remaining -= size
                    row = {**row, "projectedIdentity": identity}
                else:
                    raise ValueError("unsupported projection entry")
        projected[path] = row

    root = os.path.realpath(f"/proc/self/fd/{destination_root}", strict=True)
    for path in links:
        resolved = os.path.realpath(f"{root}/{path}", strict=True)
        if os.path.commonpath([root, resolved]) != root:
            raise ValueError("projection link escapes destination")
    for path in reversed(directories):
        with parent_descriptor(destination_root, path) as (destination, name):
            fd = os.open(name, DIRECTORY, dir_fd=destination)
            try:
                os.fchmod(fd, 0o555)
            finally:
                os.close(fd)
    return list(projected.values())
