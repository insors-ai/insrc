# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Confined disposal for a live private qualification run.

The owner must create the run and quarantine in a protected namespace, retain
the binding descriptor, and prove actor closure and the live export exchange.
Receipts cannot reconstruct this capability.
"""

import ctypes
import hashlib
import hmac
import os
import secrets
import stat
from contextlib import ExitStack


OPEN_DIRECTORY = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
MAX_ENTRIES = 100_000
MAX_DEPTH = 64


def component(name):
    if not name or name in (".", "..") or "/" in name or "\x00" in name:
        raise ValueError("invalid fixture component")
    return name


def mount_identity(fd):
    with open(f"/proc/self/fdinfo/{fd}", encoding="ascii") as info:
        for line in info:
            if line.startswith("mnt_id:"):
                return os.fstat(fd).st_dev, int(line.split()[1])
    raise ValueError("fixture mount identity unavailable")


def move_without_replacement(source, name, target, quarantine_name):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(source, os.fsencode(name), target, os.fsencode(quarantine_name), 1):
        raise OSError(ctypes.get_errno(), "could not quarantine fixture")


class LiveFixtureDisposal:
    def __init__(self, binding, parent_name, run_name, quarantine, *,
                 original_parent=None, original_run=None):
        self._stack = ExitStack()
        self.parent_name, self.run_name = component(parent_name), component(run_name)
        self._used = False
        self._requires_private_parent = original_parent is not None
        self.progress = {"deletionConfirmed":False,"removedEntries":0,
                         "disposition":"retained","quarantineName":None}
        try:
            self.binding = self._retain(os.dup(binding))
            self.parent = self._retain(os.dup(original_parent) if original_parent is not None
                                       else os.open(self.parent_name, OPEN_DIRECTORY, dir_fd=self.binding))
            self.require_original_parent()
            self.run = self._retain(os.dup(original_run) if original_run is not None
                                    else os.open(self.run_name, OPEN_DIRECTORY, dir_fd=self.parent))
            self._check_entry(self.parent, self.run_name, self.run)
            self.quarantine = self._retain(os.dup(quarantine))
            quarantine_info = os.fstat(self.quarantine)
            if (quarantine_info.st_uid != os.geteuid() or quarantine_info.st_mode & 0o077
                    or not stat.S_ISDIR(quarantine_info.st_mode)):
                raise ValueError("quarantine must be private and owned")
            self.mount = mount_identity(self.binding)
            for fd in (self.parent, self.run, self.quarantine):
                if mount_identity(fd) != self.mount:
                    raise ValueError("fixture mount boundary")
                if os.path.samestat(os.fstat(fd), quarantine_info) and fd != self.quarantine:
                    raise ValueError("quarantine aliases the fixture")
        except BaseException:
            self.close()
            raise

    def _retain(self, fd):
        self._stack.callback(os.close, fd)
        return fd

    def close(self):
        self._used = True
        self._stack.close()

    def _check_entry(self, parent, name, held):
        current = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if not os.path.samestat(current, os.fstat(held)) or not stat.S_ISDIR(current.st_mode):
            raise ValueError("original fixture entry replaced")

    def require_original_parent(self):
        self._check_entry(self.binding, self.parent_name, self.parent)
        if self._requires_private_parent:
            info = os.fstat(self.parent)
            if (info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700):
                raise ValueError("original qualification parent no longer private")

    def _scan(self, root, stack):
        entries = []

        def visit(parent, depth):
            if depth > MAX_DEPTH:
                raise ValueError("fixture depth bound")
            for entry in os.listdir(parent):
                name = component(entry)
                index = len(entries)
                entries.append(None)
                if index >= MAX_ENTRIES:
                    raise ValueError("fixture entry bound")
                info = os.stat(name, dir_fd=parent, follow_symlinks=False)
                if stat.S_ISDIR(info.st_mode):
                    child = os.open(name, OPEN_DIRECTORY, dir_fd=parent)
                    stack.callback(os.close, child)
                    if not os.path.samestat(info, os.fstat(child)) or mount_identity(child) != self.mount:
                        raise ValueError("fixture descendant identity or mount changed")
                    visit(child, depth + 1)
                elif (not (stat.S_ISREG(info.st_mode) or stat.S_ISSOCK(info.st_mode))
                      or info.st_nlink != 1):
                    raise ValueError("unexpected fixture entry or link")
                entries[index] = parent, name, info

        visit(root, 0)
        return entries

    def dispose(self, evidence, exchange_export, recheck_closed_authority):
        """Run once. Both callbacks belong to the currently retained owner."""
        if self._used:
            raise ValueError("original fixture capability already settled")
        self._used = True
        if not isinstance(evidence, bytes) or not 0 < len(evidence) <= 16 * 1024 ** 2:
            raise ValueError("invalid pre-disposal evidence size")
        expected = hashlib.sha256(evidence).hexdigest()
        quarantine_name = secrets.token_hex(24)

        def remove(parent, name, is_directory):
            try:
                if is_directory:
                    os.rmdir(name, dir_fd=parent)
                else:
                    os.unlink(name, dir_fd=parent)
            finally:
                # A signal can arrive after a successful syscall and before
                # Python resumes. Check the retained directory for the effect.
                try:
                    os.stat(name, dir_fd=parent, follow_symlinks=False)
                except FileNotFoundError:
                    self.progress["removedEntries"] += 1
                    self.progress["disposition"] = "partial"
                    if parent == self.quarantine:
                        self.progress["quarantineName"] = None
                        self.progress["disposition"] = "disposed-unconfirmed"

        def recheck_quarantine():
            recheck_closed_authority()
            self.require_original_parent()
            self._check_entry(self.quarantine, quarantine_name, self.run)

        try:
            recheck_closed_authority()
            actual = exchange_export(evidence)
            if not isinstance(actual, str) or not hmac.compare_digest(actual, expected):
                raise ValueError("pre-disposal export acknowledgement mismatch")
            recheck_closed_authority()
            self.require_original_parent()
            self._check_entry(self.parent, self.run_name, self.run)
            collision = False
            try:
                move_without_replacement(self.parent, self.run_name, self.quarantine, quarantine_name)
            except FileExistsError:
                collision = True
                raise
            finally:
                if not collision:
                    try:
                        os.stat(quarantine_name, dir_fd=self.quarantine, follow_symlinks=False)
                    except FileNotFoundError:
                        pass
                    else:
                        self.progress["quarantineName"] = quarantine_name
            self._check_entry(self.quarantine, quarantine_name, self.run)
            with ExitStack() as stack:
                root = os.open(quarantine_name, OPEN_DIRECTORY, dir_fd=self.quarantine)
                stack.callback(os.close, root)
                self._check_entry(self.quarantine, quarantine_name, self.run)
                if (not os.path.samestat(os.fstat(root), os.fstat(self.run))
                        or mount_identity(root) != self.mount):
                    raise ValueError("moved fixture is not the original run")
                for parent, name, expected_info in reversed(self._scan(root, stack)):
                    recheck_quarantine()
                    if not os.path.samestat(expected_info, os.stat(name, dir_fd=parent, follow_symlinks=False)):
                        raise ValueError("fixture changed during disposal")
                    remove(parent, name, stat.S_ISDIR(expected_info.st_mode))
                    recheck_quarantine()
                recheck_quarantine()
                remove(self.quarantine, quarantine_name, True)
                os.fsync(self.quarantine)
                os.fsync(self.parent)
            recheck_closed_authority()
            self.require_original_parent()
            return {"deletionConfirmed":True,"removedEntries":self.progress["removedEntries"]}
        except (OSError, ValueError, KeyboardInterrupt) as error:
            return {**self.progress,"reason":str(error) or type(error).__name__}
