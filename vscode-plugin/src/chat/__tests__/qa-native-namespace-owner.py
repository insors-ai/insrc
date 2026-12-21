"""PID 1 for an owned native qualification namespace, not a runtime provider.

Like the existing WSL owner fixtures, reap adopted children with waitpid. Reap
while the test is running: otherwise orphan zombies prevent real group ESRCH.
Only the namespace's own direct root child receives forwarded signals.
"""
import json, os, signal, sys

if os.getpid() != 1 or len(sys.argv) < 3:
    raise SystemExit(125)
report, command = sys.argv[1], sys.argv[2:]
os.umask(0o077)
root = os.fork()
if root == 0:
    os.execv(command[0], command)
root_status = None
adopted = []
def forward(signum, _frame):
    if root_status is None:
        try: os.kill(root, signum)
        except ProcessLookupError: pass
signal.signal(signal.SIGTERM, forward)
signal.signal(signal.SIGINT, forward)
while True:
    try: pid, status = os.waitpid(-1, 0)
    except InterruptedError: continue
    except ChildProcessError: break
    if pid == root: root_status = os.waitstatus_to_exitcode(status)
    else: adopted.append({'pid': pid, 'exitCode': os.waitstatus_to_exitcode(status)})
with open(report, 'x') as output:
    json.dump({'namespaceInitPid': 1, 'rootExitCode': root_status, 'adopted': adopted, 'waitpidECHILD': True}, output)
    output.flush()
    os.fsync(output.fileno())
raise SystemExit(root_status if root_status is not None and root_status >= 0 else 125)
