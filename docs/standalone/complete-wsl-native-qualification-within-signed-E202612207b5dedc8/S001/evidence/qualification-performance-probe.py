import hashlib
import json
import os
from pathlib import Path
import runpy
import statistics
import subprocess
import sys
import tempfile
import time

root = Path(sys.argv[1])
fixtures = Path('scripts/__tests__/fixtures')
traces = [runpy.run_path(str(path))['trace_forked_case']
          for path in (root/'trace-before.py', fixtures/'wsl-qualification-trace.py')]
projections = [runpy.run_path(str(path))
               for path in (root/'projection-before.py', fixtures/'wsl-qualification-projection.py')]
image_set = runpy.run_path(str(fixtures/'wsl-qualification-images.py'))['ProtectedImageSet']

def compare(first, second):
    durations = [[], []]
    for index in (0, 1, 1, 0, 0, 1):
        start = time.monotonic_ns()
        (first, second)[index]()
        durations[index].append((time.monotonic_ns()-start)//1_000_000)
    return {name: {'runsMs': rows, 'medianMs': statistics.median(rows)}
            for name, rows in zip(('before','after'), durations)}

with tempfile.TemporaryDirectory() as d:
    work = Path(d)
    assembly = work/'probe.s'
    assembly.write_text('.global _start\n.text\n_start:\n mov $1000,%r12\nloop:\n mov $39,%rax\n syscall\n dec %r12\n jnz loop\n mov $60,%rax\n xor %edi,%edi\n syscall\n')
    binary = work/'probe'
    subprocess.run(['/usr/bin/as','-o',work/'probe.o',assembly],check=True)
    subprocess.run(['/usr/bin/ld','-o',binary,work/'probe.o'],check=True)
    binary.chmod(0o555)
    sha = hashlib.sha256(binary.read_bytes()).hexdigest()
    with binary.open('rb') as input_file:
        images = image_set([(input_file.fileno(),'fixture/probe',sha)])
    def run_trace(index):
        receipt = traces[index](lambda:os.execv(binary,[binary]),images,timeout=15)
        actor, = receipt['actors']
        assert receipt['kernelNoChildren'] and actor['exitCode']==0
        assert actor['images']==[{'path':'fixture/probe','sha256':sha}]
    try:
        tracing=compare(lambda:run_trace(0),lambda:run_trace(1))
    finally:
        images.close()
    source = work/'source'
    source.mkdir()
    rows=[]
    data=b'qualification fixture'
    digest=hashlib.sha256(data).hexdigest()
    parent=source
    for depth in range(10):
        parent=parent/f'level{depth}'
        parent.mkdir()
        rows.append({'path':str(parent.relative_to(source)),'kind':'directory','mode':0o755})
    for index in range(5000):
        item=parent/f'item{index}'
        item.write_bytes(data)
        rows.append({'path':str(item.relative_to(source)),'kind':'file','size':len(data),'mode':0o644,'sha256':digest})
    def check_projection(index, destination):
        source_fd=os.open(source,os.O_RDONLY|os.O_DIRECTORY)
        destination_fd=os.open(destination,os.O_RDONLY|os.O_DIRECTORY)
        try:
            observed=projections[index]['project_candidate_tree'](source_fd,destination_fd,rows)
            assert len(observed)==len(rows)
            projections[index]['verify_protected_tree'](destination_fd,observed)
        finally:
            os.close(source_fd)
            os.close(destination_fd)
        for folder,subdirs,_ in os.walk(destination):
            os.chmod(folder,0o700)
    counter=iter(range(6))
    def run_projection(index):
        destination=work/f'out{next(counter)}'
        destination.mkdir()
        check_projection(index,destination)
    projection=compare(lambda:run_projection(0),lambda:run_projection(1))
print(json.dumps({'trace1000Syscalls':tracing,'projectAndVerify5000Files':projection},indent=2))
