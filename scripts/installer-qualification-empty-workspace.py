"""Empty the workspace directory handle inherited from the qualification owner.

The VM's qualification account has exclusive control of this workspace
through retirement. The workspace lock serializes cleanup helpers within
that account.
"""

import fcntl
import hashlib
import json
import os
import select
import stat
import sys

STAGING = ".insrc-retirement"
DIRECTORY_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
PATH_FLAGS = getattr(os, "O_PATH", os.O_RDONLY) | os.O_DIRECTORY | os.O_NOFOLLOW
OLLAMA_ROOT = "home/deps/ollama"


def owner_alive():
    if select.select([0], [], [], 0)[0]:
        raise RuntimeError("Qualification retirement coordinator exited")


def mount_id(fd):
    if sys.platform != "linux":
        return None
    with open(f"/proc/self/fdinfo/{fd}", encoding="ascii") as descriptor:
        for line in descriptor:
            if line.startswith("mnt_id:"):
                return int(line.split()[1])
    raise RuntimeError("Missing qualification directory mount identity")


def directory_still_bound(fd, name, expected_mount, parent=None):
    if expected_mount is None:
        return identity(os.stat(name, dir_fd=parent, follow_symlinks=False)) == identity(os.fstat(fd))
    observed = os.open(name, PATH_FLAGS, dir_fd=parent)
    try:
        if mount_id(observed) != expected_mount:
            raise RuntimeError("Mount changed at qualification directory: " + name)
        return identity(os.fstat(observed)) == identity(os.fstat(fd))
    finally:
        os.close(observed)


def require_workspace_path(fd, path, expected_mount):
    if expected_mount is not None:
        parent = os.open(os.path.dirname(path), PATH_FLAGS)
        try:
            if mount_id(parent) != expected_mount:
                raise RuntimeError("Mounted filesystem at disposable qualification workspace")
        finally:
            os.close(parent)
    if not directory_still_bound(fd, path, expected_mount):
        raise RuntimeError("Qualification workspace moved from its admitted path")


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


def hardlink_content(fd, name, entry):
    with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd), "rb") as source:
        before = os.fstat(source.fileno())
        if not stat.S_ISREG(before.st_mode) or identity(before) != identity(entry) or leaf_metadata(before) != leaf_metadata(entry):
            raise RuntimeError("Qualification hard link changed during verification: " + name)
        digest = hashlib.sha256()
        for block in iter(lambda: source.read(1024 * 1024), b""):
            owner_alive()
            digest.update(block)
        if leaf_metadata(os.fstat(source.fileno())) != leaf_metadata(before):
            raise RuntimeError("Qualification hard link changed during verification: " + name)
        return digest.hexdigest()


def verify_entry(entry, recorded, path, fd=None, name=None):
    key = identity(entry)
    if not recorded or recorded[0] != key:
        raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
    if not stat.S_ISDIR(entry.st_mode):
        metadata = leaf_metadata(entry)
        original = recorded[1]
        # Removing a recorded hard link changes its siblings' ctime and link count.
        if original != metadata:
            if original[:3] != metadata[:3] or metadata[4] >= original[4]:
                raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
            if len(recorded) < 3 or hardlink_content(fd, name, entry) != recorded[2]:
                raise RuntimeError("Qualification hard link contents changed: " + path)


def inspect(fd, device, owner, inventory=None, prefix="", names=None, remove=False, guard=lambda: None):
    owner_alive()
    guard()
    current = os.fstat(fd)
    current_mount = mount_id(fd)
    if current.st_dev != device or current.st_uid != owner:
        raise RuntimeError("Unexpected mounted or foreign qualification directory")
    if remove and not current.st_mode & stat.S_IWUSR:
        os.fchmod(fd, stat.S_IMODE(current.st_mode) | stat.S_IWUSR)
    for name in os.listdir(fd) if names is None else names:
        owner_alive()
        path = prefix + name
        entry = owned_entry(fd, name, device, owner)
        directory = stat.S_ISDIR(entry.st_mode)
        record = [identity(entry), [] if directory else leaf_metadata(entry)]
        if inventory is None:
            if stat.S_ISREG(entry.st_mode) and entry.st_nlink > 1:
                record.append(hardlink_content(fd, name, entry))
            yield path, record
        else:
            record = inventory.get(path)
            verify_entry(entry, record, path, fd=fd, name=name)
        if directory:
            child = os.open(name, DIRECTORY_FLAGS, dir_fd=fd)
            try:
                verify_entry(os.fstat(child), record, path)
                if mount_id(child) != current_mount:
                    raise RuntimeError("Mounted filesystem in qualification workspace: " + path)

                def guard_child():
                    guard()
                    if not directory_still_bound(child, name, current_mount, parent=fd):
                        raise RuntimeError("Qualification subdirectory moved from its admitted path: " + path)
                yield from inspect(child, device, owner, inventory, path + "/", remove=remove, guard=guard_child)
            finally:
                os.close(child)
        if remove:
            owner_alive()
            guard()
            observed = owned_entry(fd, name, device, owner)
            if identity(observed) != identity(entry) or (not directory and leaf_metadata(observed) != leaf_metadata(entry)):
                raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
            if directory:
                os.rmdir(name, dir_fd=fd)
            else:
                os.unlink(name, dir_fd=fd)
    if remove:
        os.fsync(fd)


def workspace_snapshot(fd, device, owner):
    names = os.listdir(fd)
    if STAGING in names:
        raise RuntimeError("Unexpected legacy staging in disposable qualification workspace")
    return {"entries": dict(inspect(fd, device, owner, names=names))}


def ollama_snapshot(fd, device, owner, records):
    def lookup(parent, parts):
        name, *tail = parts
        entry = owned_entry(parent, name, device, owner)
        if not tail:
            if not stat.S_ISREG(entry.st_mode):
                raise RuntimeError("Qualification dependency record is not a regular file")
            return [identity(entry), leaf_metadata(entry)]
        child = os.open(name, DIRECTORY_FLAGS, dir_fd=parent)
        try:
            if identity(os.fstat(child)) != identity(entry):
                raise RuntimeError("Qualification dependency directory changed")
            return lookup(child, tail)
        finally:
            os.close(child)
    updates = {}
    for record in records:
        path, observed = json.loads(record)
        parts = path.split("/")
        if not path.startswith(OLLAMA_ROOT + "/") or any(part in ("", ".", "..") for part in parts):
            raise RuntimeError("Qualification dependency record is outside its private namespace")
        key, metadata = lookup(fd, parts)
        if list(map(str, key[:3] + metadata)) != observed:
            raise RuntimeError("Qualification dependency file changed after verification: " + path)
        updates[path] = [key, metadata]
    return updates


def read_inventory(filename, expected_digest, expected_size):
    with os.fdopen(os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
            raise RuntimeError("Qualification inventory is not a file")
        payload = source.read(int(expected_size) + 1)
    if len(payload) != int(expected_size) or hashlib.sha256(payload).hexdigest() != expected_digest:
        raise RuntimeError("Qualification workspace inventory changed")
    return json.loads(payload)


def is_ollama_path(path):
    return path == OLLAMA_ROOT or path.startswith(OLLAMA_ROOT + "/")


def empty(fd, device, owner, snapshot, check_only=False, guard=lambda: None):
    def empty_inventory(guard_entries, legacy=False):
        def current_names():
            return [name for name in os.listdir(fd) if not (legacy and name == STAGING)]

        guard_entries()
        if check_only:
            if current_names():
                raise RuntimeError("Retired qualification workspace is not empty")
            return
        inventory = snapshot["entries"]
        names = current_names()
        for _ in inspect(fd, device, owner, inventory, names=names, guard=guard_entries):
            pass
        for _ in inspect(fd, device, owner, inventory, names=names, remove=True, guard=guard_entries):
            pass
        guard_entries()
        if current_names():
            raise RuntimeError("Qualification workspace is not empty")

    if "staging" not in snapshot:
        empty_inventory(guard)
        return

    guard()
    stage = os.open(STAGING, DIRECTORY_FLAGS, dir_fd=fd)
    try:
        info = os.fstat(stage)
        current_mount = mount_id(fd)
        if mount_id(stage) != current_mount:
            raise RuntimeError("Mounted filesystem at legacy qualification staging")
        if identity(info) != snapshot["staging"] or info.st_mode & 0o077:
            raise RuntimeError("Qualification retirement staging directory changed")

        def guard_legacy():
            guard()
            if not directory_still_bound(stage, STAGING, current_mount, parent=fd):
                raise RuntimeError("Qualification retirement staging directory moved")

        guard_legacy()
        if os.listdir(stage):
            raise RuntimeError("Unresolved legacy qualification staging requires verified reclamation")
        empty_inventory(guard_legacy, legacy=True)
        if os.listdir(stage):
            raise RuntimeError("Unresolved legacy qualification staging requires verified reclamation")
    finally:
        os.close(stage)


if __name__ == "__main__":
    mode = sys.argv[1]
    lock_workspace(3)
    workspace = os.fstat(3)
    if mode == "--snapshot":
        json.dump(workspace_snapshot(3, workspace.st_dev, workspace.st_uid), sys.stdout, separators=(",", ":"))
    elif mode == "--snapshot-ollama":
        json.dump(ollama_snapshot(3, workspace.st_dev, workspace.st_uid, sys.argv[2:]), sys.stdout, separators=(",", ":"))
    else:
        filename, expected_digest, expected_size, workspace_path, *overlay = sys.argv[2:]
        inventory = read_inventory(filename, expected_digest, expected_size)
        if overlay:
            updates = read_inventory(*overlay)
            if not updates or not all(is_ollama_path(path) for path in updates):
                raise RuntimeError("Qualification dependency inventory is outside its private namespace")
            inventory["entries"].update(updates)
        workspace_mount = mount_id(3)
        empty(3, workspace.st_dev, workspace.st_uid, inventory, mode == "--check-empty",
              guard=lambda: require_workspace_path(3, workspace_path, workspace_mount))
