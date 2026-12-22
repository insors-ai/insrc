import ctypes
import hashlib
import json
import os
import subprocess
import tempfile
from contextlib import ExitStack
from pathlib import Path

with tempfile.TemporaryDirectory(prefix="insrc-qf-composed-", dir="/var/tmp") as temporary:
    base = Path(temporary)
    base.chmod(0o755)
    with ExitStack() as scope:
        def directory(path, mode=0o700):
            path.mkdir(mode=mode)
            fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
            scope.callback(os.close, fd)
            return fd
        source, backing, mountpoint = (base / name for name in ("source", "backing", "view"))
        source_fd = directory(source)
        backing_fd = directory(backing, 0o755)
        view_fd = directory(mountpoint, 0o755)
        directory(backing / "fixtures", 0o755)
        binding = base / "binding"
        binding_fd = directory(binding)
        directory(binding / "runs")
        original = binding / "runs" / "original"
        data_fd = directory(original)
        quarantine_fd = directory(base / "quarantine")
        os.fchown(data_fd, 1000, 1000)
        (source / "exit.s").write_text(".global _start\n.text\n_start:\n mov $60,%rax\n xor %rdi,%rdi\n syscall\n")
        subprocess.run(("/usr/bin/as", "-o", str(source / "exit.o"), str(source / "exit.s")), check=True)
        subprocess.run(("/usr/bin/ld", "-o", str(source / "exit"), str(source / "exit.o")), check=True)
        checksum = hashlib.sha256((source / "exit").read_bytes()).hexdigest()
        project_regular_file(source_fd, backing_fd, {"path":"exit","kind":"file","mode":0o755,"sha256":checksum})
        with (backing / "exit").open("rb") as projected:
            images = ProtectedImageSet([(projected.fileno(), "fixture/exit", checksum)])
        scope.callback(images.close)
        owner = LiveFixtureDisposal(binding_fd, "runs", "original", quarantine_fd)
        scope.callback(owner.close)
        sentinel = binding / "sentinel"
        sentinel.write_text("preserve")
        with mount_protected_projection(backing_fd, view_fd, data_fd) as view:
            def actor():
                enter_protected_projection(view, 1000, 1000)
                assert os.getresuid() == (1000, 1000, 1000)
                assert not Path("/etc/passwd").exists()
                Path("/fixtures/synthetic").write_text("owned data")
                os.execv("/exit", ["/exit"])
            trace = trace_forked_case(actor, images, timeout=8)
        evidence = json.dumps(trace, sort_keys=True).encode()
        exported = base / "exported-evidence"
        def export(payload):
            with exported.open("xb") as stream:
                stream.write(payload)
                stream.flush()
                os.fsync(stream.fileno())
            folder = os.open(base, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(folder)
            finally:
                os.close(folder)
            return hashlib.sha256(exported.read_bytes()).hexdigest()
        def recheck():
            assert trace["kernelNoChildren"]
        disposition = owner.dispose(evidence, export, recheck)
        assert disposition == {"deletionConfirmed": True, "removedEntries": 2}, disposition
        assert not original.exists() and sentinel.read_text() == "preserve"
        assert len(trace["actors"]) == 1 and trace["actors"][0]["images"] == [
            {"path":"fixture/exit","sha256":checksum}
        ]
        print(json.dumps({"trace": trace, "disposition": disposition,
                          "exportSha256": hashlib.sha256(exported.read_bytes()).hexdigest(),
                          "unrelatedDataPreserved": True, "qualification": False}))
