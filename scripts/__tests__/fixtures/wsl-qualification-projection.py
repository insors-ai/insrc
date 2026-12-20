# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Copy verified fixture material through owned directory descriptors.

The supervisor supplies descriptors from the authenticated run and closes all
writers before sealing its execution mount. This module does not grant authority.
"""

import ctypes
import errno
import hashlib
import os
import posixpath
import re
import stat
import struct
import subprocess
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
            # The source owner is the enrolled actor. Reproduce its execute right
            # after moving the image to trusted root ownership.
            execute = 0o111 if row["mode"] & 0o100 else 0
            os.fchmod(output_fd, 0o444 | execute)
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


def validate_regular_file(row, byte_budget):
    if row.get("kind") != "file" or "hardlinkTo" in row:
        raise ValueError("expected a primary regular-file row")
    if not isinstance(row.get("mode"), int) or not 0 <= row["mode"] <= 0o777:
        raise ValueError("invalid projection mode")
    if not re.fullmatch("[a-f0-9]{64}", row.get("sha256", "")):
        raise ValueError("invalid projection digest")
    if not 0 <= byte_budget <= MAX_TREE_BYTES:
        raise ValueError("invalid projection byte budget")


def project_regular_file(source_root, destination_root, row, byte_budget=MAX_TREE_BYTES):
    """Project one primary regular-file row. Link topology belongs to the tree owner."""
    validate_regular_file(row, byte_budget)
    with parent_descriptor(source_root, row["path"]) as (source, name):
        with parent_descriptor(destination_root, row["path"]) as (destination, _):
            return project_file(source, destination, name, row, byte_budget)


def project_candidate_tree(source_root, destination_root, entries, *, system_baseline=False):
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
                    source_target = row.get("sourceTarget", target) if system_baseline else target
                    if (not target or target.startswith("/") or resolved == ".."
                            or resolved.startswith("../")
                            or os.readlink(name, dir_fd=source) != source_target):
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
                    validate_regular_file(row, remaining)
                    size, identity = project_file(source, destination, name, row, remaining)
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


def project_official_runtime(source_root, destination_root, runtime_rows):
    """Map the verified official runtime inventory to the common tree format."""
    entries = []
    for item in runtime_rows:
        if not isinstance(item, list) or len(item) < 2:
            raise ValueError("invalid runtime inventory row")
        path, kind = item[:2]
        row = {"path": path, "kind": kind}
        if kind == "directory" and len(item) == 2:
            pass
        elif kind == "link" and len(item) == 3:
            row["target"] = item[2]
        elif kind == "file" and len(item) == 4:
            execute_mode = item[2]
            if type(execute_mode) is not int or execute_mode < 0 or execute_mode & ~0o111:
                raise ValueError("invalid verified runtime execute mode")
            row.update(mode=execute_mode, sha256=item[3])
        else:
            raise ValueError("invalid runtime inventory row")
        entries.append(row)
    return project_candidate_tree(source_root, destination_root, entries)


def mount_command(program, *arguments, pass_fds=()):
    subprocess.run(
        [program, *arguments], check=True, timeout=5, pass_fds=pass_fds,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        env={"PATH": "/usr/bin:/bin", "LANG": "C"},
    )


def prepare_null_device(backing_root):
    os.mkdir("dev", 0o755, dir_fd=backing_root)
    with parent_descriptor(backing_root, "dev/null") as (parent, name):
        os.close(os.open(name, WRITE_NEW, 0o000, dir_fd=parent))
        os.fchmod(parent, 0o555)


def verify_null_device(info):
    if (not stat.S_ISCHR(info.st_mode) or info.st_uid != 0
            or (os.major(info.st_rdev), os.minor(info.st_rdev)) != (1, 3)):
        raise ValueError("expected the Linux null device")


@contextmanager
def mount_protected_projection(backing_root, mountpoint, fixture_root, *, null_device=False):
    """Mount the frozen tree and the owned fixture in a private mount namespace.

    The caller owns namespace creation and all three directory descriptors.
    The backing tree has been populated and all writers have closed.
    """
    if os.geteuid() != 0:
        raise PermissionError("protected projection requires trusted supervisor")
    if os.path.samestat(os.stat("/proc/self/ns/mnt"), os.stat("/proc/1/ns/mnt")):
        raise ValueError("protected projection requires a distinct mount namespace")
    # Refuse a shared or slave mount tree. The trusted supervisor starts a new
    # namespace and makes its mount propagation recursively private.
    with open("/proc/self/mountinfo", encoding="utf-8") as mounts:
        for line in mounts:
            metadata = line.split(" - ", 1)[0].split()[6:]
            if any(tag.startswith(("shared:", "master:", "propagate_from:"))
                   for tag in metadata):
                raise ValueError("protected projection requires private mount propagation")
    if os.listdir(mountpoint):
        raise ValueError("projection mountpoint must be empty")
    for fd in (backing_root, mountpoint):
        info = os.fstat(fd)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise ValueError("projection directories must have protected ownership")
    names = [os.path.realpath(f"/proc/self/fd/{fd}", strict=True)
             for fd in (backing_root, mountpoint)]
    backing_path, view_path = names
    if os.path.commonpath(names) in names:
        raise ValueError("projection backing and mountpoint overlap")
    data_mount = f"{view_path}/fixtures"
    before = os.stat("fixtures", dir_fd=backing_root, follow_symlinks=False)
    if not stat.S_ISDIR(before.st_mode) or before.st_uid != 0 or before.st_mode & 0o022:
        raise ValueError("projection fixture mountpoint is not a protected directory")
    mounted = []
    try:
        mount_command("/usr/bin/mount", "--bind", backing_path, view_path)
        mounted.append(view_path)
        mount_command("/usr/bin/mount", "-o", "remount,bind,ro,nosuid,nodev", view_path)
        mount_command("/usr/bin/mount", "--no-canonicalize", "--bind",
                      f"/proc/self/fd/{fixture_root}", data_mount, pass_fds=(fixture_root,))
        mounted.append(data_mount)
        mount_command("/usr/bin/mount", "-o", "remount,bind,rw,noexec,nosuid,nodev", data_mount)
        if null_device:
            # D-Bus opens /dev/null at startup. Expose only this inert device
            # through its held descriptor and a separate noexec/nosuid mount.
            null_mount = f"{view_path}/dev/null"
            source = os.open("/dev/null", os.O_PATH | os.O_NOFOLLOW | os.O_CLOEXEC)
            try:
                source_info = os.fstat(source)
                verify_null_device(source_info)
                mount_command("/usr/bin/mount", "--no-canonicalize", "--bind",
                              f"/proc/self/fd/{source}", null_mount, pass_fds=(source,))
                mounted.append(null_mount)
                mount_command("/usr/bin/mount", "-o", "remount,bind,ro,nosuid,noexec,dev", null_mount)
                flags = os.statvfs(null_mount).f_flag
                required = os.ST_RDONLY | os.ST_NOSUID | os.ST_NOEXEC
                if (flags & required != required or flags & os.ST_NODEV
                        or not os.path.samestat(os.stat(null_mount, follow_symlinks=False), source_info)):
                    raise ValueError("protected null-device binding changed")
            finally:
                os.close(source)
        view_flags = os.statvfs(view_path).f_flag
        data_flags = os.statvfs(data_mount).f_flag
        view_required = os.ST_RDONLY | os.ST_NOSUID | os.ST_NODEV
        data_required = os.ST_NOEXEC | os.ST_NOSUID | os.ST_NODEV
        if ((view_flags & view_required) != view_required
                or (data_flags & data_required) != data_required
                or data_flags & os.ST_RDONLY):
            raise ValueError("projection mount flags differ from policy")
        if (not os.path.samestat(os.stat(view_path), os.fstat(backing_root))
                or not os.path.samestat(os.stat(data_mount), os.fstat(fixture_root))):
            raise ValueError("projection mount identity mismatch")
        yield view_path
    finally:
        for path in reversed(mounted):
            mount_command("/usr/bin/umount", path)


def enter_protected_projection(view_path, uid, gid):
    """Enter the sealed root in a dedicated forked actor before any case code."""
    if os.getresuid() != (0, 0, 0) or uid <= 0 or gid <= 0:
        raise PermissionError("expected trusted privileged setup and enrolled identity")
    libc = ctypes.CDLL(None, use_errno=True)
    fd = os.open(view_path, DIRECTORY)
    try:
        required = os.ST_RDONLY | os.ST_NODEV | os.ST_NOSUID
        if os.fstatvfs(fd).f_flag & required != required:
            raise ValueError("execution root mount is not protected")
        os.fchdir(fd)
        os.chroot(".")
        os.chdir("/")
    finally:
        os.close(fd)

    # Even descriptors opened by ancestors cannot refer outside the new root.
    # close_range covers the entire descriptor table, including inherited
    # descriptors above the current resource limit.
    if libc.close_range(ctypes.c_uint(3), ctypes.c_uint(-1), ctypes.c_uint(0)):
        raise OSError(ctypes.get_errno(), "could not close inherited host descriptors")
    if libc.prctl(38, 1, 0, 0, 0):
        raise OSError(ctypes.get_errno(), "could not set no_new_privs")
    # This implementation is confined to the measured Linux-x64 qualification
    # profile, whose ABI supports capability indices 0 through 63.
    for capability in range(64):
        if libc.prctl(24, capability, 0, 0, 0) and ctypes.get_errno() != errno.EINVAL:
            raise OSError(ctypes.get_errno(), "could not drop capability bounding set")
    os.setgroups([])
    os.setresgid(gid, gid, gid)
    os.setresuid(uid, uid, uid)


def verify_protected_tree(root, correspondence):
    """Walk the sealed directory tree, checking each identity and name."""
    children = {}
    rows = {row["path"]: row for row in correspondence}
    if len(rows) != len(correspondence):
        raise ValueError("duplicate sealed projection path")
    links = {}
    for row in correspondence:
        directory, name = posixpath.split(row["path"])
        children.setdefault(directory, set()).add(name)
        if row["kind"] == "file":
            original = row.get("hardlinkTo", row["path"])
            links[original] = links.get(original, 0) + 1

    def verify_directory(fd, path):
        if set(os.listdir(fd)) != children.get(path, set()):
            raise ValueError("sealed projection directory does not match inventory")
        for name in sorted(children.get(path, ())):
            logical = posixpath.join(path, name)
            row = rows[logical]
            if row["kind"] == "directory":
                child = os.open(name, DIRECTORY, dir_fd=fd)
                try:
                    info = os.fstat(child)
                    if info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o555:
                        raise ValueError("sealed projection directory metadata differs")
                    verify_directory(child, logical)
                finally:
                    os.close(child)
            elif row["kind"] == "link":
                if os.readlink(name, dir_fd=fd) != row["target"]:
                    raise ValueError("sealed projection link target differs")
            elif row["kind"] == "file":
                primary = row.get("hardlinkTo", logical)
                image = os.open(name, READ_FILE, dir_fd=fd)
                try:
                    info = os.fstat(image)
                    if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid()
                            or info.st_nlink != links[primary]
                            or identify(image) != rows[primary]["projectedIdentity"]):
                        raise ValueError("sealed projection file identity differs")
                    if primary == logical:
                        with os.fdopen(os.dup(image), "rb") as content:
                            if hashlib.file_digest(content, "sha256").hexdigest() != row["sha256"]:
                                raise ValueError("sealed projection file bytes differ")
                finally:
                    os.close(image)
            elif row["kind"] == "null-device":
                if logical != "dev/null" or row.get("major") != 1 or row.get("minor") != 3:
                    raise ValueError("sealed null-device declaration differs")
                verify_null_device(os.stat(name, dir_fd=fd, follow_symlinks=False))
            elif row["kind"] != "owned-mount":
                raise ValueError("unknown sealed projection entry")

    verify_directory(root, "")


@contextmanager
def watch_projection_source(root, rows, *, baseline=False, source_path=None):
    """Latch changes to source names and the files needed by the baseline."""
    libc = ctypes.CDLL(None, use_errno=True)
    fd = libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
    if fd < 0:
        raise OSError(ctypes.get_errno(), "source continuity observer unavailable")
    change_metadata = 0x4 | 0x400 | 0x800
    write_file = 0x2 | 0x8
    change_children = 0x40 | 0x80 | 0x100 | 0x200

    measured_children = {}
    watch_names = {}
    if baseline:
        for row in rows:
            parent, name = posixpath.split(row["path"])
            measured_children.setdefault(parent, set()).add(os.fsencode(name))

    def watch(handle, mask, names):
        location = os.fsencode(f"/proc/self/fd/{handle}")
        descriptor = libc.inotify_add_watch(fd, location, mask | 0x20000000)  # IN_MASK_ADD
        if descriptor < 0:
            raise OSError(ctypes.get_errno(), "source continuity watch unavailable")
        if names is None:
            watch_names[descriptor] = None
        elif watch_names.get(descriptor, ()) is not None:
            watch_names.setdefault(descriptor, set()).update(names)

    changed = False
    event_header = struct.Struct("=iIII")

    def require_unchanged():
        nonlocal changed
        if not changed:
            for _ in range(64):
                try:
                    data = os.read(fd, 65536)
                except BlockingIOError:
                    return
                offset = 0
                while offset < len(data):
                    descriptor, mask, _, size = event_header.unpack_from(data, offset)
                    offset += event_header.size
                    name = data[offset:offset + size].split(b"\0", 1)[0]
                    offset += size
                    names = watch_names.get(descriptor)
                    if mask & 0x4000 or names is None or not name or name in names:
                        changed = True
                        break
                if changed:
                    break
            changed = True
        if changed:
            label = "measured platform baseline" if baseline else "measured projection"
            raise ValueError(label + " source changed")

    try:
        if source_path is not None:
            if not source_path.startswith("/") or source_path == "/":
                raise ValueError("invalid projection source path")
            parent = os.open("/", DIRECTORY)
            try:
                for component in components(source_path[1:]):
                    watch(parent, change_metadata | change_children, (os.fsencode(component),))
                    child = os.open(component, DIRECTORY, dir_fd=parent)
                    os.close(parent)
                    parent = child
                if (not os.path.samestat(os.fstat(parent), os.fstat(root))
                        or mount_identity(parent) != mount_identity(root)):
                    raise ValueError("projection source path differs from the admitted root")
            finally:
                os.close(parent)
        watch(root, change_metadata | change_children | write_file,
              measured_children.get("", ()) if baseline else None)
        for row in rows:
            kind = row["kind"]
            if kind != "directory" and (not baseline or kind != "file"):
                continue
            with parent_descriptor(root, row["path"]) as (parent, name):
                handle = os.open(name, DIRECTORY if kind == "directory" else READ_FILE, dir_fd=parent)
                try:
                    mask = change_metadata
                    if kind == "file" or not baseline:
                        mask |= write_file
                    if kind == "directory":
                        mask |= change_children
                    watch(handle, mask, measured_children.get(row["path"], ()) if baseline else None)
                finally:
                    os.close(handle)
        require_unchanged()
        yield require_unchanged
    finally:
        os.close(fd)
