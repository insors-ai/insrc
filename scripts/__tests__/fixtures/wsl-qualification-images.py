# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Correlate observed executable mappings to supervisor-held immutable images."""

import os
import re
import stat
from contextlib import ExitStack


IMAGE_LINE = re.compile(
    r"([0-9a-f]+)-([0-9a-f]+)[ \t]+([r-][w-][x-][ps])[ \t]+"
    r"([0-9a-f]+)[ \t]+([0-9a-f]+):([0-9a-f]+)[ \t]+([0-9]+)"
    r"(?:[ \t]+(.*))?"
)
MAX_MAPS_BYTES = 4 * 1024 ** 2
KERNEL_IMAGES = frozenset({"[vdso]", "[vsyscall]"})


def image_key(info):
    return os.major(info.st_dev), os.minor(info.st_dev), info.st_ino


class ProtectedImageSet:
    """One image table from already verified, protected descriptors."""

    def __init__(self, images):
        self._images = {}
        self._held = ExitStack()
        try:
            for fd, logical_path, digest in images:
                self._record(fd, logical_path, digest)
        except BaseException:
            self.close()
            raise

    def _record(self, fd, logical_path, digest):
        held = os.dup(fd)
        self._held.callback(os.close, held)
        info = os.fstat(held)
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o222:
            raise ValueError("unprotected image descriptor")
        if not re.fullmatch(r"[a-f0-9]{64}", digest):
            raise ValueError("invalid protected image digest")
        key = image_key(info)
        retained = self._images.get(key)
        if retained is not None and retained["sha256"] != digest:
            raise ValueError("inconsistent protected image identity")
        if retained is None:
            self._images[key] = {"path": logical_path, "sha256": digest}

    def close(self):
        self._images.clear()
        self._held.close()

    def check_maps(self, maps):
        if not maps or len(maps) > MAX_MAPS_BYTES:
            raise ValueError("executable maps unavailable or outside budget")
        images = {}
        anonymous = 0
        for line in maps.splitlines():
            row = IMAGE_LINE.fullmatch(line)
            if row is None:
                raise ValueError("unrecognized executable mapping format")
            start, end, flags, offset, major, minor, inode, name = row.groups()
            if flags[2] != "x":
                continue
            if int(end, 16) <= int(start, 16):
                raise ValueError("invalid executable mapping range")
            key = int(major, 16), int(minor, 16), int(inode)
            if key == (0, 0, 0):
                if name in KERNEL_IMAGES:
                    continue
                if not name or re.fullmatch(r"\[anon:[^\]]+\]", name):
                    anonymous += 1
                    continue
                raise ValueError("unexpected special executable mapping")
            if flags[1] == "w" or not name or name.endswith(" (deleted)"):
                raise ValueError("writable, missing or deleted executable image")
            image = self._images.get(key)
            if image is None:
                raise ValueError("unmeasured executable image identity")
            images[key] = image
        return {"images": list(images.values()), "anonymousExecutableRanges": anonymous}
