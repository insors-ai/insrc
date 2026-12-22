"""Empty the workspace directory handle inherited from the qualification owner.

The VM's qualification account has exclusive control of this workspace and
its private staging directory through retirement. The workspace lock
serializes cleanup helpers within that account.
"""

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
OLLAMA_ROOT = "home/deps/ollama"


LIBC = ctypes.CDLL(None, use_errno=True)
if sys.platform == "darwin":
    RENAME, NO_REPLACE = LIBC.renameatx_np, 0x00000004  # RENAME_EXCL
else:
    RENAME, NO_REPLACE = LIBC.renameat2, 1  # RENAME_NOREPLACE
RENAME.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
RENAME.restype = ctypes.c_int


def stage_entry(fd, stage, name, destination):
    if RENAME(fd, os.fsencode(name), stage, os.fsencode(destination), NO_REPLACE):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error), name)


def owner_alive():
    if select.select([0], [], [], 0)[0]:
        raise RuntimeError("Qualification retirement coordinator exited")


def require_workspace_path(fd, path):
    if identity(os.stat(path, follow_symlinks=False)) != identity(os.fstat(fd)):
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


def verify_entry(entry, recorded, path, moved=False, fd=None, name=None):
    key = identity(entry)
    if not recorded or recorded[0] != key:
        raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
    if not stat.S_ISDIR(entry.st_mode):
        metadata = leaf_metadata(entry)
        original = recorded[1]
        # Rename affects ctime, and removing a recorded hard link can affect its siblings.
        if original != metadata:
            if original[:3] != metadata[:3] or metadata[4] > original[4] or (not moved and metadata[4] == original[4]):
                raise RuntimeError("Unrecorded or changed entry in qualification workspace: " + path)
            if original[4] > 1 and (len(recorded) < 3 or hardlink_content(fd, name, entry) != recorded[2]):
                raise RuntimeError("Qualification hard link contents changed: " + path)


def workspace_names(fd):
    return [name for name in os.listdir(fd) if name != STAGING]


def staging_name(path):
    return hashlib.sha256(os.fsencode(path)).hexdigest()


def remove_staged(stage, name, device, owner, path, record, source=None, guard=lambda: None):
    owner_alive()
    try:
        entry = owned_entry(stage, name, device, owner)
        verify_entry(entry, record, path, moved=True, fd=stage, name=name)
    except RuntimeError:
        if source is not None:
            source_fd, source_name = source
            try:
                stage_entry(stage, source_fd, name, source_name)
            except FileExistsError:
                # A new public entry won the name. Preserve both entries.
                pass
        raise
    guard()
    if stat.S_ISDIR(entry.st_mode):
        os.rmdir(name, dir_fd=stage)
    else:
        os.unlink(name, dir_fd=stage)


def inspect(fd, device, owner, inventory=None, prefix="", names=None, stage=None, guard=lambda: None, moved_inodes=()):
    owner_alive()
    current = os.fstat(fd)
    if current.st_dev != device or current.st_uid != owner:
        raise RuntimeError("Unexpected mounted or foreign qualification directory")
    if stage is not None and not current.st_mode & stat.S_IWUSR:
        guard()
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
            verify_entry(entry, record, path, moved=tuple(identity(entry)) in moved_inodes, fd=fd, name=name)
        if directory:
            child = os.open(name, DIRECTORY_FLAGS, dir_fd=fd)
            try:
                verify_entry(os.fstat(child), record, path)
                def guard_child():
                    guard()
                    if identity(owned_entry(fd, name, device, owner)) != identity(os.fstat(child)):
                        raise RuntimeError("Qualification subdirectory moved from its admitted path: " + path)
                yield from inspect(child, device, owner, inventory, path + "/", stage=stage,
                                   guard=guard_child, moved_inodes=moved_inodes)
            finally:
                os.close(child)
        if stage is not None:
            # Move each entry, including nested leaves, off its original path
            # before verifying its identity and removing it in private staging.
            destination = staging_name(path)
            guard()
            stage_entry(fd, stage, name, destination)
            remove_staged(stage, destination, device, owner, path, record, source=(fd, name), guard=guard)
    if stage is not None:
        os.fsync(fd)


def staging_snapshot(fd, device, owner):
    os.mkdir(STAGING, 0o700, dir_fd=fd)
    key = identity(owned_entry(fd, STAGING, device, owner))
    return {"staging": key, "entries": dict(inspect(fd, device, owner, None, names=workspace_names(fd)))}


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
    guard()
    stage = os.open(STAGING, DIRECTORY_FLAGS, dir_fd=fd)
    try:
        info = os.fstat(stage)
        if identity(info) != snapshot["staging"] or info.st_mode & 0o077:
            raise RuntimeError("Qualification retirement staging directory changed")
        def guard_stage():
            guard()
            if identity(owned_entry(fd, STAGING, device, owner)) != identity(os.fstat(stage)):
                raise RuntimeError("Qualification retirement staging directory moved")
        guard_stage()
        if check_only:
            if workspace_names(fd) or os.listdir(stage):
                raise RuntimeError("Retired qualification workspace is not empty")
            return
        inventory = snapshot["entries"]
        pending = os.listdir(stage)
        moved_inodes = set()
        if pending:
            # The serial helper can leave only the entry it just moved. Its
            # rename updates the staging directory's mtime. A later write to
            # that private entry changes its ctime, even if its mtime is reset.
            if len(pending) != 1:
                raise RuntimeError("Unexpected number of qualification staging entries")
            staged_at = os.fstat(stage).st_mtime_ns
            recorded = {staging_name(path): path for path in inventory}
            for name in pending:
                path = recorded.get(name)
                if path is None:
                    raise RuntimeError("Unrecorded qualification staging entry: " + name)
                entry = owned_entry(stage, name, device, owner)
                verify_entry(entry, inventory[path], path, moved=True, fd=stage, name=name)
                if entry.st_ctime_ns > staged_at:
                    raise RuntimeError("Qualification staging entry changed after its move: " + path)
                moved_inodes.add(tuple(identity(entry)))
        # Staging a link changes ctime for its remaining links. Check their
        # saved identity and metadata before removing any staged entry.
        names = workspace_names(fd)
        for _ in inspect(fd, device, owner, inventory, names=names, moved_inodes=moved_inodes):
            pass
        if pending:
            for name in pending:
                path = recorded[name]
                remove_staged(stage, name, device, owner, path, inventory[path], guard=guard_stage)
        for _ in inspect(fd, device, owner, inventory, names=names, stage=stage, guard=guard_stage):
            pass
        guard_stage()
        if workspace_names(fd) or os.listdir(stage):
            raise RuntimeError("Qualification workspace is not empty")
        os.fsync(stage)
    finally:
        os.close(stage)


if __name__ == "__main__":
    mode = sys.argv[1]
    lock_workspace(3)
    workspace = os.fstat(3)
    if mode == "--snapshot":
        json.dump(staging_snapshot(3, workspace.st_dev, workspace.st_uid), sys.stdout, separators=(",", ":"))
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
        empty(3, workspace.st_dev, workspace.st_uid, inventory, mode == "--check-empty",
              guard=lambda: require_workspace_path(3, workspace_path))
