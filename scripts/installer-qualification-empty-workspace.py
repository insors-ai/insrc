"""Empty the workspace directory handle inherited from the qualification owner."""

import ctypes
import fcntl
import hashlib
import json
import os
import select
import stat
import sys

STAGING = ".insrc-retirement"
DIRECTORY_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def stage_entry(fd, stage, name):
    libc = ctypes.CDLL(None, use_errno=True)
    if sys.platform == "darwin":
        rename, no_replace = libc.renameatx_np, 0x00000004  # RENAME_EXCL
    else:
        rename, no_replace = libc.renameat2, 1  # RENAME_NOREPLACE
    rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    encoded = os.fsencode(name)
    if rename(fd, encoded, stage, encoded, no_replace):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error), name)


def owner_alive():
    if select.select([0], [], [], 0)[0]:
        raise RuntimeError("Qualification retirement coordinator exited")


def lock_workspace(fd):
    # A killed helper releases the advisory lock without leaving stale lock files.
    while True:
        owner_alive()
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return
        except BlockingIOError:
            if select.select([0], [], [], 0.05)[0]:
                raise RuntimeError("Qualification retirement coordinator exited")


def identity(entry):
    return [entry.st_dev, entry.st_ino, entry.st_uid, stat.S_IFMT(entry.st_mode)]


def leaf_metadata(entry):
    return [entry.st_mode, entry.st_size, entry.st_mtime_ns, entry.st_ctime_ns, entry.st_nlink]


def owned_entry(fd, name, device, owner):
    entry = os.stat(name, dir_fd=fd, follow_symlinks=False)
    if entry.st_uid != owner or entry.st_dev != device:
        raise RuntimeError("Foreign entry in qualification workspace: " + name)
    return entry


def inspect(fd, device, owner, inventory, prefix="", remove=False, names=None, moved=False):
    owner_alive()
    current = os.fstat(fd)
    if current.st_dev != device or current.st_uid != owner:
        raise RuntimeError("Unexpected mounted or foreign qualification directory")
    if remove and not current.st_mode & stat.S_IWUSR:
        os.fchmod(fd, stat.S_IMODE(current.st_mode) | stat.S_IWUSR)
    for name in os.listdir(fd) if names is None else names:
        owner_alive()
        path = prefix + name
        try:
            original = owned_entry(fd, name, device, owner)
            directory = stat.S_ISDIR(original.st_mode)
            metadata = [] if directory else leaf_metadata(original)
            key = identity(original)
            if inventory is None:
                yield path, [key, metadata]
            else:
                recorded = inventory.get(path)
                if not recorded or recorded[0] != key or (recorded[1] != metadata and (
                    directory or recorded[1][:3] != metadata[:3]
                    or metadata[4] > recorded[1][4] or (not moved and metadata[4] == recorded[1][4])
                )):
                    # Removing a recorded hard link can update a sibling entry's ctime and link count.
                    raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
            if directory:
                child = os.open(name, DIRECTORY_FLAGS, dir_fd=fd)
                try:
                    if key != identity(os.fstat(child)):
                        raise RuntimeError("Qualification subdirectory changed")
                    yield from inspect(child, device, owner, inventory, path + "/", remove)
                    if remove:
                        if key != identity(owned_entry(fd, name, device, owner)):
                            raise RuntimeError("Qualification subdirectory changed")
                        os.rmdir(name, dir_fd=fd)
                finally:
                    os.close(child)
            elif remove:
                latest = owned_entry(fd, name, device, owner)
                if key != identity(latest) or metadata != leaf_metadata(latest):
                    raise RuntimeError("Qualification entry changed")
                os.unlink(name, dir_fd=fd)
        except FileNotFoundError:
            if inventory is None:
                raise
            # A prior or simultaneous retirement may have removed the entry.
    if remove and names is None and os.listdir(fd):
        raise RuntimeError("Qualification workspace is not empty")


def workspace_names(fd):
    return [name for name in os.listdir(fd) if name != STAGING]


def enable_directory_move(fd, name, inventory):
    recorded, _ = inventory[name]
    if recorded[3] != stat.S_IFDIR:
        return
    directory = os.open(name, DIRECTORY_FLAGS, dir_fd=fd)
    try:
        entry = os.fstat(directory)
        if identity(entry) != recorded:
            raise RuntimeError("Qualification subdirectory changed")
        # Some filesystems require write access to update a directory's parent.
        if not entry.st_mode & stat.S_IWUSR:
            os.fchmod(directory, stat.S_IMODE(entry.st_mode) | stat.S_IWUSR)
    finally:
        os.close(directory)


def staging_snapshot(fd, device, owner):
    os.mkdir(STAGING, 0o700, dir_fd=fd)
    key = identity(owned_entry(fd, STAGING, device, owner))
    return {"staging": key, "entries": dict(inspect(fd, device, owner, None, names=workspace_names(fd)))}


def empty(fd, device, owner, snapshot, check_only=False):
    stage = os.open(STAGING, DIRECTORY_FLAGS, dir_fd=fd)
    try:
        info = os.fstat(stage)
        if identity(info) != snapshot["staging"] or info.st_mode & 0o077:
            raise RuntimeError("Qualification retirement staging directory changed")
        if check_only:
            if workspace_names(fd) or os.listdir(stage):
                raise RuntimeError("Retired qualification workspace is not empty")
            return
        inventory = snapshot["entries"]
        for _ in inspect(stage, device, owner, inventory, moved=True):
            pass
        for _ in inspect(stage, device, owner, inventory, remove=True, moved=True):
            pass
        # A staged hard link can change ctime for its public siblings. Once it
        # is removed, the smaller link count identifies that expected change.
        names = workspace_names(fd)
        for _ in inspect(fd, device, owner, inventory, names=names):
            pass
        for name in names:
            owner_alive()
            # Move the entry off its public path before checking its identity again.
            # An unexpected replacement remains intact in staging for diagnosis.
            try:
                enable_directory_move(fd, name, inventory)
                stage_entry(fd, stage, name)
            except FileNotFoundError:
                continue
            for _ in inspect(stage, device, owner, inventory, names=[name], moved=True):
                pass
            for _ in inspect(stage, device, owner, inventory, names=[name], remove=True, moved=True):
                pass
        if workspace_names(fd) or os.listdir(stage):
            raise RuntimeError("Qualification workspace is not empty")
    finally:
        os.close(stage)


if __name__ == "__main__":
    mode = sys.argv[1]
    lock_workspace(3)
    workspace = os.fstat(3)
    if mode == "--snapshot":
        json.dump(staging_snapshot(3, workspace.st_dev, workspace.st_uid), sys.stdout, separators=(",", ":"))
    else:
        filename, expected_digest, expected_size = sys.argv[2:]
        with os.fdopen(os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as source:
            if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
                raise RuntimeError("Qualification inventory is not a file")
            payload = source.read(int(expected_size) + 1)
        if len(payload) != int(expected_size) or hashlib.sha256(payload).hexdigest() != expected_digest:
            raise RuntimeError("Qualification workspace inventory changed")
        empty(3, workspace.st_dev, workspace.st_uid, json.loads(payload), mode == "--check-empty")
