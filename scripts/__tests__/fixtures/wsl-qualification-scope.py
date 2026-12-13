# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Privileged composition for one authenticated WSL qualification invocation."""

import base64
import errno
import gzip
import hashlib
import json
import os
import re
import shutil
import tempfile
import time
from contextlib import ExitStack, contextmanager
from pathlib import Path


def open_canonical_directory(path):
    if not isinstance(path, str) or not path.startswith("/"):
        raise ValueError("expected an absolute directory")
    current = os.open("/", DIRECTORY)
    try:
        for part in components(path[1:]):
            child = os.open(part, DIRECTORY, dir_fd=current)
            os.close(current)
            current = child
        return os.dup(current)
    finally:
        os.close(current)


@contextmanager
def open_qualification_scope(request, trusted, export_to_host):
    """Consume a request only after channel authentication and admission.

    trusted is produced by the fixed Windows launcher from its verified staging
    assets and actual selected WSL context. Request fields cannot choose a
    platform baseline, interpreter, external command or evidence destination.
    """
    if set(request) != {"root", "plan", "context", "projection"}:
        raise ValueError("unexpected qualification scope input")
    root = request["root"]
    binding_path = trusted["stateRoot"]
    match = re.fullmatch(re.escape(binding_path) + r"/(protected-native-[a-f0-9-]{36})/run", root)
    if match is None or request["context"] != trusted["context"]:
        raise ValueError("qualification scope does not match authenticated binding")
    scope_name = match[1]
    projection = request["projection"]
    if set(projection) != {"candidateEntries", "runtimeEntries"}:
        raise ValueError("qualification projection input")
    staged = tempfile.mkdtemp(prefix="insrc-qualified-view-", dir=trusted["scratchParent"])
    safe_to_remove_stage = True
    try:
        with ExitStack() as handles:
            def retain(fd):
                handles.callback(os.close, fd)
                return fd
            binding = retain(open_canonical_directory(binding_path))
            if (mount_identity(binding) != tuple(trusted["fixtureMount"])
                    or os.fstat(binding).st_ino != trusted["stateRootInode"]):
                raise ValueError("admitted ext4 fixture identity changed")
            parent = None
            instance = None
            published = False
            startup = retain(open_canonical_directory(staged))
            if mount_identity(startup) != mount_identity(binding):
                raise ValueError("qualification scratch must use the admitted ext4 mount")

            def record_disposition():
                nonlocal safe_to_remove_stage
                if not published:
                    safe_to_remove_stage = False
                    record_interrupted_disposition(startup, scope_name, None)
                elif instance is None:
                    record_interrupted_disposition(parent, scope_name, None)
                else:
                    instance.record_interruption(parent)

            # Establish the original handle under protected scratch before
            # publishing any name in the enrolled user's state directory.
            def close_setup():
                try:
                    record_disposition()
                finally:
                    if parent is not None:
                        os.close(parent)

            handles.callback(close_setup)
            os.mkdir("original", 0o700, dir_fd=startup)
            parent = os.open("original", DIRECTORY, dir_fd=startup)
            os.mkdir("run", 0o700, dir_fd=parent)
            data = retain(os.open("run", DIRECTORY, dir_fd=parent))
            os.fchown(data, trusted["uid"], trusted["gid"])
            move_without_replacement(startup, "original", binding, scope_name)
            published = True

            quarantine_path = tempfile.mkdtemp(prefix="insrc-qf-quarantine-", dir=trusted["scratchParent"])

            def remove_empty_quarantine():
                try:
                    os.rmdir(quarantine_path)
                except OSError as error:
                    if error.errno != errno.ENOTEMPTY:
                        raise

            # Leave any retained original or substituted object untouched in
            # independently owned quarantine, even if the enrolled path moves.
            handles.callback(remove_empty_quarantine)
            quarantine = retain(open_canonical_directory(quarantine_path))
            original = LiveFixtureDisposal(binding, scope_name, "run", quarantine,
                                           original_parent=parent, original_run=data)
            original.progress["quarantineDirectory"] = quarantine_path
            handles.callback(original.close)

            stage = Path(staged)
            backing, mountpoint = stage/"backing", stage/"view"
            backing.mkdir(mode=0o755)
            mountpoint.mkdir(mode=0o755)
            destination = retain(open_canonical_directory(str(backing)))
            target = retain(open_canonical_directory(str(mountpoint)))
            if mount_identity(destination) != mount_identity(binding):
                raise ValueError("protected view must use admitted ext4 storage")
            host_root = retain(os.open("/", DIRECTORY))
            watches = [handles.enter_context(watch_projection_source(
                host_root, trusted["baselineEntries"], baseline=True))]
            baseline = project_candidate_tree(host_root, destination, trusted["baselineEntries"],
                                               system_baseline=True)
            projections = [("", destination, baseline)]
            for label, root_path, rows, copier in (
                ("candidate", trusted["candidate"], projection["candidateEntries"], project_candidate_tree),
                ("runtime", trusted["runtime"], projection["runtimeEntries"], project_official_runtime),
                ("harness", trusted["harness"], trusted["harnessEntries"], project_candidate_tree),
            ):
                os.mkdir(label, 0o755, dir_fd=destination)
                output = retain(os.open(label, DIRECTORY, dir_fd=destination))
                source = retain(open_canonical_directory(root_path))
                watched_rows = ([{"path":row[0], "kind":row[1]} for row in rows]
                                if label == "runtime" else rows)
                watches.append(handles.enter_context(watch_projection_source(
                    source, watched_rows, source_path=root_path)))
                if label == "candidate":
                    rows = [{**row, "admittedMode": row["mode"], "mode": row["mode"] & ~0o111}
                            if row["kind"] == "file" and row["path"].startswith("docs/") else row
                            for row in rows]
                copied = copier(source, output, rows)
                os.fchmod(output, 0o555)
                projections.append((label+"/", output, copied))
            for needed in ("proc", "fixtures"):
                os.mkdir(needed, 0o755, dir_fd=destination)

            prepare_null_device(destination)
            image_table, image_handles = [], []
            correspondence = [{"path":label,"kind":"directory"} for label in (
                "candidate","runtime","harness","proc","dev")]
            correspondence.extend((
                {"path":"fixtures","kind":"owned-mount"},
                {"path":"dev/null","kind":"null-device","major":1,"minor":3},
            ))
            os.chmod(backing / "proc", 0o555)
            try:
                for prefix, view_fd, rows in projections:
                    for row in rows:
                        path = prefix + row["path"]
                        recorded = {**row, "path":path}
                        if "hardlinkTo" in recorded:
                            recorded["hardlinkTo"] = prefix + row["hardlinkTo"]
                        correspondence.append(recorded)
                        if row["kind"] != "file" or path.startswith("candidate/docs/"):
                            continue
                        with parent_descriptor(view_fd, row["path"]) as (directory, name):
                            fd = os.open(name, READ_FILE, dir_fd=directory)
                        if os.read(fd, 4) != b"\x7fELF":
                            os.close(fd)
                            continue
                        image_handles.append(fd)
                        image_table.append((fd, path, row["sha256"]))
                        if len(image_handles) > 2048:
                            raise ValueError("projected executable image bound exceeded")
                images = ProtectedImageSet(image_table)
            finally:
                for handle in image_handles:
                    os.close(handle)
            handles.callback(images.close)
            safe_to_remove_stage = False
            with ExitStack() as mounts:
                view = mounts.enter_context(mount_protected_projection(destination,target,data,null_device=True))
                view_handle = os.open(view, DIRECTORY)
                try:
                    verify_protected_tree(view_handle, correspondence)
                    sealed_mount = mount_identity(view_handle)
                finally:
                    os.close(view_handle)
                for unchanged in watches:
                    unchanged()
                wire = json.dumps({"sealedMount":{"device":sealed_mount[0],"id":sealed_mount[1]},
                                   "entries":correspondence},
                                  sort_keys=True, separators=(",", ":")).encode()
                view_digest = hashlib.sha256(wire).hexdigest()
                packed = base64.b64encode(gzip.compress(wire, compresslevel=4, mtime=0)).decode()
                instance = QualificationScope(root, request["plan"], original, view, view_digest,
                                              data, images, trusted, export_to_host, mounts.close,
                                              packed, watches)
                yield instance
            safe_to_remove_stage = True
    finally:
        # If a mount did not settle, retain staging instead of walking into it.
        if safe_to_remove_stage:
            shutil.rmtree(staged)


class QualificationScope:
    def __init__(self, root, plan, original, view, view_digest, data, images, trusted, exporter, unmount,
                 correspondence, watches):
        self.root, self.original, self.view, self.digest = root, original, view, view_digest
        self.data, self.images, self.trusted, self.exporter = data, images, trusted, exporter
        self.cases = plan["cases"]
        self.next_case = 0
        self.actors_closed = False
        self.unmount = unmount
        self.correspondence, self.watches = correspondence, watches
        self.run_id = Path(root).parent.name
        self.disposal = None
        self.settled = False

    def observation(self):
        return {"root":self.root,"viewDigest":self.digest}

    def recheck(self, value):
        if value != self.observation():
            raise ValueError("qualification view correlation failed")
        for unchanged in self.watches:
            unchanged()
        return self.observation()

    def run_case(self, value):
        if (self.actors_closed or self.next_case >= len(self.cases)
                or value != {"root":self.root,"id":self.cases[self.next_case]["id"]}):
            raise ValueError("case is outside the admitted serial plan")
        result = run_native_case_in_view(
            self.view, self.data, self.cases[self.next_case], self.trusted["nativePins"],
            self.trusted["workerSha256"], self.images, self.trusted["uid"], self.trusted["gid"])
        self.next_case += 1
        return result

    def close_actors(self, value):
        if value != {"root":self.root}:
            raise ValueError("actor closure scope mismatch")
        self.unmount()
        self.actors_closed = True
        return {"actorsClosed":True,"kernelNoChildren":True,
                "sealedCorrespondenceGzipBase64":self.correspondence}

    def settle(self, value, require_live_peer, confirm_export_authority):
        if (set(value) != {"root","evidence","digest"} or value["root"] != self.root
                or not self.actors_closed or self.next_case != len(self.cases)):
            raise ValueError("qualification settlement requires complete case closure")
        for unchanged in self.watches:
            unchanged()
        evidence = value["evidence"].encode()
        if hashlib.sha256(evidence).hexdigest() != value["digest"]:
            raise ValueError("qualification evidence digest differs")
        valid_until = None

        def recheck():
            require_live_peer()
            self.confirm_closed()
            if valid_until is not None and time.time_ns() // 1_000_000 >= valid_until:
                raise ValueError("post-export qualification authority expired")

        def acknowledge(payload):
            nonlocal valid_until
            digest = self.exporter("pre-disposal", self.run_id, payload)
            valid_until = confirm_export_authority()
            return digest

        receipt = self.original.dispose(evidence, acknowledge, recheck)
        self.disposal = receipt
        # Keep the last physical outcome available if teardown or the outer
        # controller fails after the worker has received a provisional result.
        record_interrupted_disposition(self.original.parent, self.run_id, receipt,
                                      filename="settlement-pending.json")
        if receipt["deletionConfirmed"]:
            recheck()
        provisional = {**receipt, "deletionConfirmed":False,
                       "settlementPending":receipt["deletionConfirmed"]}
        terminal = json.dumps(provisional,sort_keys=True,separators=(",",":")).encode()
        terminal_sha = hashlib.sha256(terminal).hexdigest()
        if self.exporter("terminal",self.run_id,terminal) != terminal_sha:
            raise ValueError("terminal disposition export failed acknowledgement")
        if receipt["deletionConfirmed"]:
            recheck()
        return {**receipt,"preDisposalEvidenceSha256":value["digest"],
                "terminalEvidenceSha256":terminal_sha,
                "terminalExportVerified":True,"actorsClosed":True}

    def finish_settlement(self):
        self.settled = True

    def record_interruption(self, parent):
        if not self.settled:
            record_interrupted_disposition(parent, self.run_id, self.disposal or self.original.progress)

    def confirm_closed(self):
        if not self.actors_closed:
            raise ValueError("qualification actor closure is unavailable")
        self.original.require_original_parent()
        live = open_canonical_directory(self.trusted["stateRoot"])
        try:
            current = os.fstat(live)
            if (not os.path.samestat(current,os.fstat(self.original.binding))
                    or mount_identity(live) != self.original.mount
                    or current.st_uid != self.trusted["uid"]
                    or stat.S_IMODE(current.st_mode) != 0o700):
                raise ValueError("admitted qualification state root was replaced")
        finally:
            os.close(live)


def record_interrupted_disposition(parent, run_id, disposal, *, filename="interrupted-disposition.json"):
    if disposal is None:
        receipt = {"disposition":"retained","removedEntries":0}
    elif disposal["deletionConfirmed"]:
        receipt = {"disposition":"disposed-unconfirmed-export",
                   "removedEntries":disposal["removedEntries"]}
    else:
        receipt = disposal
    fd = os.open(filename, WRITE_NEW, 0o600, dir_fd=parent)
    with os.fdopen(fd, "wb") as sink:
        sink.write(json.dumps({**receipt,"run":run_id,"deletionConfirmed":False},
                              separators=(",",":")).encode())
        sink.flush()
        os.fsync(sink.fileno())
    os.fsync(parent)
