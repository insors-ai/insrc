"""Empty the workspace directory handle inherited from the qualification owner."""

import os
import select
import stat
import sys


def owner_alive():
    if select.select([0], [], [], 0)[0]:
        raise RuntimeError("Qualification retirement coordinator exited")


def identity(entry):
    return entry.st_dev, entry.st_ino, entry.st_uid


def empty(fd, device, owner):
    owner_alive()
    current = os.fstat(fd)
    if current.st_dev != device or current.st_uid != owner:
        raise RuntimeError("Unexpected mounted or foreign qualification directory")
    if not current.st_mode & stat.S_IWUSR:
        os.fchmod(fd, stat.S_IMODE(current.st_mode) | stat.S_IWUSR)
    for name in os.listdir(fd):
        owner_alive()
        try:
            original = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if original.st_uid != owner or original.st_dev != device:
                raise RuntimeError("Foreign entry in qualification workspace: " + name)
            if stat.S_ISDIR(original.st_mode):
                child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                try:
                    if identity(original) != identity(os.fstat(child)):
                        raise RuntimeError("Qualification subdirectory changed")
                    empty(child, device, owner)
                    if identity(original) != identity(os.stat(name, dir_fd=fd, follow_symlinks=False)):
                        raise RuntimeError("Qualification subdirectory changed")
                    os.rmdir(name, dir_fd=fd)
                finally:
                    os.close(child)
            else:
                if identity(original) != identity(os.stat(name, dir_fd=fd, follow_symlinks=False)):
                    raise RuntimeError("Qualification entry changed")
                os.unlink(name, dir_fd=fd)
        except FileNotFoundError:
            # A simultaneous replay may already have removed this entry.
            continue
    if os.listdir(fd):
        raise RuntimeError("Qualification workspace is not empty")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-empty"]:
        if os.listdir(3):
            raise RuntimeError("Retired qualification workspace is not empty")
    else:
        workspace = os.fstat(3)
        empty(3, workspace.st_dev, workspace.st_uid)
