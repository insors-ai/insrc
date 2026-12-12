# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Read-only inventory of the declared distro inputs for protected native cases."""

import hashlib
import json
import os
import re
import stat
import subprocess
import sys
from pathlib import Path


FIXED_PROGRAMS = ("/usr/bin/python3", "/usr/bin/dbus-daemon",
                  "/usr/bin/dbus-send", "/usr/bin/gnome-keyring-daemon")
FIXED_ASSETS = ("/etc/passwd", "/etc/group", "/usr/share/dbus-1/session.conf")
OPTIONAL_ASSET_TREES = ("/etc/dbus-1/session.d", "/usr/share/dbus-1/session.d",
                        "/usr/share/p11-kit/modules", "/usr/lib/x86_64-linux-gnu/pkcs11")
LIBRARY_NAME = re.compile(r"[A-Za-z0-9_.+-]{1,160}")
MAX_ENTRIES = 25_000


def inspect(command):
    result = subprocess.run(command, check=True, capture_output=True, text=True, timeout=10,
                            env={"PATH":"/usr/bin:/bin","LANG":"C"})
    if len(result.stdout) > 2 * 1024 * 1024:
        raise ValueError("platform inventory observation exceeded bound")
    return result.stdout


def measure_baseline(extra_names):
    if len(extra_names) > 512 or any(not LIBRARY_NAME.fullmatch(n) for n in extra_names):
        raise ValueError("invalid candidate system dependency list")
    rows, examined, library_queue = {}, set(), list(extra_names)
    aliases = {}
    for line in inspect(("/usr/sbin/ldconfig","-p")).splitlines():
        found = re.match(r"\s*(\S+) \([^)]*x86-64[^)]*\) => (/\S+)$",line)
        if found:
            aliases.setdefault(found[1],found[2])

    def checked(path):
        info = path.lstat()
        if info.st_uid != 0 or (not stat.S_ISLNK(info.st_mode) and info.st_mode & 0o022):
            raise ValueError(f"unprotected system baseline input: {path}")
        return info

    def add(path, recursive=False):
        path = Path(path)
        if path == Path("/"):
            return
        if not path.is_absolute() or not (
            path.is_relative_to("/usr") or path.is_relative_to("/etc")
            or path.parts[1] in ("lib","lib64")
        ):
            raise ValueError(f"system baseline input outside the declared roots: {path}")
        # The inventory describes aliases at their own paths and stores the
        # contents at the actual root-owned target. Descendants never traverse
        # a source symlink during projection.
        if path.parent != Path("/"):
            parent = path.parent.resolve(strict=True)
            if parent != path.parent:
                add(path.parent)
                path = parent/path.name
            add(path.parent)
        key = str(path).lstrip("/")
        if key not in rows:
            info = checked(path)
            if len(rows) >= MAX_ENTRIES:
                raise ValueError("system baseline entry bound")
            if stat.S_ISLNK(info.st_mode):
                original = os.readlink(path)
                target = path.resolve(strict=True)
                rows[key]={"path":key,"kind":"link",
                           "sourceTarget":original,"target":os.path.relpath(target,path.parent)}
                add(target,recursive)
            elif stat.S_ISDIR(info.st_mode):
                rows[key]={"path":key,"kind":"directory","mode":stat.S_IMODE(info.st_mode)}
            elif stat.S_ISREG(info.st_mode):
                fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
                with os.fdopen(fd,"rb") as stream:
                    opened=os.fstat(stream.fileno())
                    if not os.path.samestat(info,opened):
                        raise ValueError("system baseline input changed identity")
                    elf=stream.read(4)==b"\x7fELF"
                    stream.seek(0)
                    digest=hashlib.file_digest(stream,"sha256").hexdigest()
                    after=os.fstat(stream.fileno())
                    if (info.st_size,info.st_mtime_ns,info.st_ctime_ns)!=(
                        after.st_size,after.st_mtime_ns,after.st_ctime_ns):
                        raise ValueError("system baseline input changed during measurement")
                rows[key]={"path":key,"kind":"file","mode":stat.S_IMODE(info.st_mode),
                           "size":info.st_size,"sha256":digest}
                if elf:
                    metadata=inspect(("/usr/bin/readelf","-l","-d",str(path)))
                    library_queue.extend(re.findall(r"\(NEEDED\)\s+Shared library: \[([^\]]+)\]",metadata))
                    for interpreter in re.findall(r"Requesting program interpreter: ([^\]]+)\]",metadata):
                        add(interpreter)
            else:
                raise ValueError("unsupported system baseline entry")
        if recursive and path.is_dir() and not path.is_symlink():
            for item in sorted(path.iterdir()):
                if item.name != "__pycache__":
                    add(item,True)

    for path in FIXED_PROGRAMS+FIXED_ASSETS:
        add(path)
    python = Path(FIXED_PROGRAMS[0]).resolve(strict=True).name
    if not re.fullmatch(r"python3\.\d+",python):
        raise ValueError("unexpected qualification Python interpreter")
    add(f"/usr/lib/{python}",True)
    for path in OPTIONAL_ASSET_TREES:
        if Path(path).exists():
            add(path,True)
    while library_queue:
        name=library_queue.pop()
        if name in examined:
            continue
        examined.add(name)
        if name not in aliases:
            raise ValueError(f"declared system library is unavailable: {name}")
        add(aliases[name])
    return sorted(rows.values(),key=lambda row:row["path"].split("/"))


if __name__=="__main__":
    print(json.dumps(measure_baseline(sys.argv[1:]),separators=(",",":")))
