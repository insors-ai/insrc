"""Empty the workspace directory handle inherited from the qualification owner."""

import fcntl
import hashlib
import json
import os
import select
import stat
import sys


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


def inspect(fd, device, owner, inventory, prefix="", remove=False):
    owner_alive()
    current = os.fstat(fd)
    if current.st_dev != device or current.st_uid != owner:
        raise RuntimeError("Unexpected mounted or foreign qualification directory")
    if remove and not current.st_mode & stat.S_IWUSR:
        os.fchmod(fd, stat.S_IMODE(current.st_mode) | stat.S_IWUSR)
    for name in os.listdir(fd):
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
                    directory or recorded[1][:3] != metadata[:3] or metadata[4] >= recorded[1][4]
                )):
                    # Removing a recorded hard link can update a sibling entry's ctime and link count.
                    raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
            if directory:
                child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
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
    if remove and os.listdir(fd):
        raise RuntimeError("Qualification workspace is not empty")


def empty(fd, device, owner, inventory):
    for _ in inspect(fd, device, owner, inventory):
        pass
    for _ in inspect(fd, device, owner, inventory, remove=True):
        pass


if __name__ == "__main__":
    mode = sys.argv[1]
    lock_workspace(3)
    workspace = os.fstat(3)
    if mode == "--check-empty":
        if os.listdir(3):
            raise RuntimeError("Retired qualification workspace is not empty")
    elif mode == "--snapshot":
        json.dump(dict(inspect(3, workspace.st_dev, workspace.st_uid, None)), sys.stdout, separators=(",", ":"))
    else:
        filename, expected_digest, expected_size = sys.argv[2:]
        with os.fdopen(os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as source:
            if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
                raise RuntimeError("Qualification inventory is not a file")
            payload = source.read(int(expected_size) + 1)
        if len(payload) != int(expected_size) or hashlib.sha256(payload).hexdigest() != expected_digest:
            raise RuntimeError("Qualification workspace inventory changed")
        empty(3, workspace.st_dev, workspace.st_uid, json.loads(payload))
