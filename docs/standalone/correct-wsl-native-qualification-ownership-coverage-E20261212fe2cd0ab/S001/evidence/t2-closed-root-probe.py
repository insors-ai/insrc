import errno, json, os, subprocess, tempfile
from contextlib import ExitStack
from pathlib import Path

def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=3).stdout.strip()

with tempfile.TemporaryDirectory(prefix="insrc-qf-view-", dir="/var/tmp") as temporary:
    base = Path(temporary)
    base.chmod(0o755)
    backing, view, data = (base / name for name in ("backing", "view", "data"))
    for directory in (backing, view, data):
        directory.mkdir(mode=0o755)
    (backing / "fixtures").mkdir(mode=0o755)
    (backing / "measured").write_bytes(b"fixed qualification mount rehearsal")
    (backing / "measured").chmod(0o444)
    os.chown(data, 1000, 1000)
    with ExitStack() as scope:
        fds = []
        for directory in (backing, view, data):
            fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
            scope.callback(os.close, fd)
            fds.append(fd)
        mounted_view = scope.enter_context(mount_protected_projection(*fds))
        assert mounted_view == str(view)
        fixture = view / "fixtures"
        flags = os.statvfs(fixture).f_flag
        assert flags & os.ST_NOEXEC and flags & os.ST_NOSUID and flags & os.ST_NODEV
        assert os.statvfs(view).f_flag & os.ST_RDONLY
        try:
            os.open(view / "measured", os.O_WRONLY)
        except OSError as error:
            assert error.errno == errno.EROFS
        else:
            raise AssertionError("execution mount was writable")
        code = """import pathlib,sys
root=pathlib.Path(sys.argv[1])
assert (root/'measured').read_bytes()==b'fixed qualification mount rehearsal'
(root/'fixtures'/'data').write_text('fixture only')
try:
    (root/'measured').write_text('must fail')
except OSError:
    pass
else:
    raise AssertionError('execution material writable')
"""
        run("/usr/bin/setpriv", "--reuid=1000", "--regid=1000", "--clear-groups",
            "--no-new-privs", "--bounding-set=-all", "/usr/bin/python3", "-I", "-S",
            "-B", "-c", code, str(view))
        assert (data / "data").read_text() == "fixture only"
        host_fd = os.open("/etc/passwd", os.O_RDONLY)
        child = os.fork()
        if child == 0:
            try:
                enter_protected_projection(str(view), 1000, 1000)
                assert os.getresuid() == (1000, 1000, 1000)
                assert os.getresgid() == (1000, 1000, 1000)
                assert not os.getgroups()
                assert not Path("/etc/passwd").exists()
                assert not Path("/proc/self/fd").exists()
                try:
                    os.fstat(host_fd)
                except OSError as error:
                    assert error.errno == errno.EBADF
                else:
                    raise AssertionError("inherited host descriptor remained open")
                assert Path("/measured").read_bytes() == b"fixed qualification mount rehearsal"
                Path("/fixtures/inside").write_text("closed view worker")
            except BaseException as error:
                os.write(2, str(error).encode())
                os._exit(1)
            os._exit(0)
        os.close(host_fd)
        assert os.waitpid(child, 0) == (child, 0)
        assert (data / "inside").read_text() == "closed view worker"
        mount = run("/usr/bin/findmnt", "--target", str(fixture), "-n", "-o", "FSTYPE,UUID")
        assert mount.startswith("ext4 ")
print(json.dumps({"readonlyView": True, "fixtureWritable": True, "fixtureNoexec": True,
                  "mountsClosed": True, "hostRootAndDescriptorsClosed": True, "fixtureFilesystem": mount}))
