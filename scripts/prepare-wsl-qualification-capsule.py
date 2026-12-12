# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Assemble the fixed root-only controller capsule from a verified harness."""

import hashlib
import json
import stat
import sys
from pathlib import Path


MODULES = ("projection","images","trace","disposal","channel","case-launch","scope","control-launch")
EPILOGUE = r'''
import base64
import hashlib
import json
import sys

def export_to_windows(stage, run_id, payload):
    if stage not in ("pre-disposal","terminal"):
        raise ValueError("invalid fixed export stage")
    encoded = base64.b64encode(payload).decode("ascii")
    sys.stdout.write(json.dumps({"stage":stage,"run":run_id,"bytes":encoded},separators=(",",":"))+"\n")
    sys.stdout.flush()
    response = sys.stdin.buffer.readline(160)
    digest = hashlib.sha256(payload).hexdigest()
    expected = f"{run_id}:{stage}:{digest}".encode("ascii")
    if response.rstrip(b"\r\n") != expected:
        raise ValueError("Windows evidence read-back acknowledgement differs")
    return digest

try:
    trusted["stateRootInode"] = require_invocation_readiness(trusted, invocation_readiness)
    with stage_qualification_control(trusted) as staged:
        receipt = run_qualification_control(staged,request,export_to_windows)
    print(json.dumps(receipt,separators=(",",":")),flush=True)
except BaseException:
    # Keep bootstrap/native diagnostics outside the controller evidence stream.
    raise SystemExit(2)
'''


def prepare(harness, manifest_digest, trusted_input, request, output):
    fixtures = harness/"scripts/__tests__/fixtures"
    manifest = (harness/"harness-manifest.v1.json").read_bytes()
    if hashlib.sha256(manifest).hexdigest() != manifest_digest:
        raise ValueError("frozen qualification harness digest differs")
    rows = {row["path"]:row["sha256"] for row in json.loads(manifest)}
    baseline = (harness/"platform-baseline.v1.json").read_bytes()
    if hashlib.sha256(baseline).hexdigest() != rows["platform-baseline.v1.json"]:
        raise ValueError("qualification platform baseline differs from frozen harness")
    sources = []
    for module in MODULES:
        path = fixtures/f"wsl-qualification-{module}.py"
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != rows[str(path.relative_to(harness))]:
            raise ValueError("qualification controller module digest differs")
        sources.append(data.decode("utf8"))
    trusted = json.loads(trusted_input.read_bytes())
    run = json.loads(request.read_bytes())
    if not isinstance(trusted,dict) or set(run) != {"operation","envelope"} or run["operation"] != "run":
        raise ValueError("fixed qualification capsule inputs")
    if trusted["controlEntrySha256"] != rows["scripts/entry.mjs"]:
        raise ValueError("qualification entry digest differs from frozen harness")
    measured = []
    all_files = {**rows,"harness-manifest.v1.json":manifest_digest}
    seen = set()
    def walk(directory):
        for path in sorted(directory.iterdir()):
            logical = path.relative_to(harness).as_posix()
            info = path.lstat()
            if stat.S_ISDIR(info.st_mode):
                measured.append({"path":logical,"kind":"directory","mode":stat.S_IMODE(info.st_mode)})
                walk(path)
            elif stat.S_ISREG(info.st_mode):
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                if all_files.get(logical) != digest:
                    raise ValueError("qualification harness file differs from frozen manifest")
                measured.append({"path":logical,"kind":"file","mode":stat.S_IMODE(info.st_mode),
                                 "size":info.st_size,"sha256":digest})
                seen.add(logical)
            else:
                raise ValueError("qualification harness contains an unexpected file type")
    walk(harness)
    if seen != set(all_files):
        raise ValueError("qualification harness file set differs from frozen manifest")
    trusted["harnessEntries"] = measured
    trusted["baselineEntries"] = json.loads(baseline)
    sources.extend((f"trusted={trusted!r}",f"request={run!r}",EPILOGUE))
    capsule = ("\n\n".join(sources)+"\n").encode()
    if len(capsule) > 4 * 1024 ** 2:
        raise ValueError("qualification capsule exceeded Windows transport budget")
    with output.open("xb") as stream:
        stream.write(capsule)
    return hashlib.sha256(capsule).hexdigest()


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit("expected harness, pinned manifest digest, trusted input, request and output")
    print(prepare(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3]),Path(sys.argv[4]),Path(sys.argv[5])))
