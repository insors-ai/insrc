# Critical self-review — T17 qualification and model-check fix

Reviewed commit 042f0c5cd, including the exact retained tooling used for candidate
a2ffa94b9. Approval remains on hold. Two HIGH qualification-tooling defects were
reproduced locally, and one MED required-coverage overstatement was confirmed.
The previous claim that no native ownership/cleanup gap remained was too strong.
The 70-case VM smoke run remains historical evidence; it did not exercise these
interleavings. This review does not assert that either race occurred in the VM.
No product implementation, lifecycle record or approval was changed for this review.

## HIGH — native pathname hashing does not bind the code actually loaded

Location: scripts/__tests__/fixtures/wsl-native-case-worker.mjs:27-29; the mapped
library observations at47-48 are recorded without checking them against the
admitted native/library inventory.

The worker hashes a pathname, calls the original dlopen with that same mutable
pathname, then hashes the pathname again. Another process can replace the file
between the first check and the loader's open, then restore it before the second
check. The resulting successful hashes describe the restored file, not necessarily
the executable image whose initializer ran. Pre/post whole-candidate inventory
checks cannot detect a completed replace-and-restore interval either.

Reproduction used the unchanged actual worker and two tiny locally compiled Node
addons in a disposable owned review workspace. Deterministic interposition at the
loader boundary renamed the admitted addon aside, loaded the alternate, then
restored the original. The real alternate initializer wrote BAD. The worker exited 0,
reported completed, listed the admitted fixture.node in nativeLoads, and both file
hash checks succeeded. It even recorded the unmeasured alternate mapped library,
but did not reject it. No verifier/grant success flags were mocked. The probe tests
the post-admission loading primitive; it does not claim a complete production-entry
exploit. The test-only preload is a way to force the filesystem interleaving, not
an injection path claimed to exist in the actual launch configuration.

Impact: the qualification tooling can report a passing native case after executing
bytes other than those admitted. The existing pre-start byte mutation test does
not cover this window. Other pathname-based helper/shared-library execution paths
also need examination; only the addon case was reproduced here.

Required correction: bind execution to verified immutable material, and reject
unexpected actual mapped images. Checking only names/bytes before and after a
load is inadequate. Add forced replacement/in-place mutation tests across relevant
load paths, then rerun affected qualification against the corrected exact candidate.

## HIGH — synthetic-fixture disposal can traverse a replaced ancestor

Location: evidence/s1-t17-native-2026-12-12/controller-source/prepare-queue.py:67-70;
this is the exact program embedded in the retained fixed-dispose-fixtures.ps1.
It is private T17 test-controller code, not a shipped application cleanup entry.

The initial root.resolve()==root check is followed by independent absolute-path
opens of each ancestor. O_NOFOLLOW protects only the last component of each open.
The descriptors are never used to walk and bind each child to its retained parent.
The final inode comparison compares two views of whichever substituted tree was
opened; it does not compare to the original authorized run directory identity.

A deterministic local probe replaced the namespace with a symlink immediately after
its descriptor was pinned, before the anchors directory was opened. The replacement
pointed to a separate private sibling tree with the same expected UUID layout.
The retained program deleted that sibling's run directory and reported
deletionConfirmed=true, while the authorized original fixture remained present.
All paths in this demonstration were newly created disposable review fixtures;
no VM or product data was touched.

Impact: the current deletion receipt is not robust evidence of disposal of the
specific owned run under an ancestor-replacement race, and the controller can
remove a different tree. The successful quiet-VM disposal is not proof of this
safety property.

Required correction: retain/revalidate actual namespace and run ownership through
disposal, use parent-relative descriptor traversal, compare the original authorized
directory identity and reject changed ancestor/context bindings. A serialized
closed/root/hash receipt alone must not authorize a newly reopened directory.
Add replacement/reparse/symlink race tests; preserve unrelated data on refusal.

## MED — the claimed credential CRUD test never exercises update

Location: scripts/wsl-native-operations.mjs:67-73 and its exact frozen T17 copy.
The test starts with an absent credential, calls setPassword once, reads it,
deletes it and confirms absence. It never changes an existing credential to a
different value, although the result string and implementation note claim CRUD
and explicitly claim update passed. The approved native fixture strategy calls
for synthetic credential CRUD.

Required correction: overwrite the same service/account with a distinct second
synthetic secret, verify the new value, then delete and confirm absence while the
same isolated service/session remains verified. Keep failure-path deletion and
complete service/child closure. Requalify the changed operation bytes.

## Evidence and review limits

Exact probe source, results, compiler/worker logs, child journals, hashes and owned
coordinator cleanup are in evidence/s1-t17-critical-self-review-2026-12-12.
Run 60e1d437-d848-428a-97ea-22323272195c ended with confirmedClosed=true. The disposal
probe's source template was compared byte-for-byte with the Python program encoded
in the retained Windows script. The native worker and operations match the frozen
harness bytes. These are local deterministic fault-injection probes, not fresh
Windows timing/load tests or a fresh audit of every earlier S1/Epic component.

To repeat, copy run-probes.mjs and cleanup-probe.py from that evidence directory
to the checkout's ignored .insrc/tmp/t17-critical-review directory and execute
its run-probes.mjs with Node22.22.1 and the host C compiler available. It acquires
the repository's owned test scope and writes only its disposable review workspace.

The analyzer mapped the suite/owner/plan/admission boundaries; its stored graph is
incomplete (38 ignore-excluded relationships), so findings rely on direct source
inspection and reproduced behavior. No unavailable automated review endpoint was
used, and no formal CR/lifecycle approval is fabricated by this note.

The four-line model-definition build fix appears sound in the reviewed scope:
it selects the existing path-free logging mode before importing the real validator,
keeps shipped-catalog pinning and invalid-entry refusal, and leaves application
admission unchanged. Actual Linux/macOS regression evidence and the fresh WSL build
support that fix. Its temporary-HOME assertion alone is not an exhaustive filesystem
I/O monitor on macOS; source inspection establishes the early path-free branch.

The known circular validation/presentation approval block remains separate.
Correcting that ordering would not resolve the three qualification findings above.
Source fixes must follow the tracked defect/build chain; the old successful run
must not be relabeled as proof for corrected executable bytes or these race cases.
