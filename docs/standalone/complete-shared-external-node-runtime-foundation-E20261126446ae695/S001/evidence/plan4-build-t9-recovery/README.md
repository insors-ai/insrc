# Host regression after the T4 recovery correction

The approved 67-file foundation scope passed all 345 tests and the direct,
serial controller regression passed all 22 tests. Node 22.22.1 was used for
each execution. Every accepted file matches its planned count, with zero
failures, cancellations, skips or TODOs. The matrix is the approved scoped
installer regression.

| Run | Coverage accepted |
| --- | --- |
| `2920da74-22e4-4838-91b1-659209a73c6b` | 40 passing files. Four failed or interrupted files and 23 unrun files were excluded. |
| `08495825-0f5f-42d2-9ef9-27d54202504b` | 26 passing files. The normal-limits test was inadvertently selected under the slow profile and excluded. The four failed or interrupted files from the first run all passed here. |
| `0616d659-c5f8-488e-a73d-1367ba62f34c` | The runtime-policy file passed under the normal profile. |

The first run overlapped both VM qualification attempts. The retry ran with
both VMs stopped and the slow-VM profile selected for fixture headroom. The
normal-profile case was rerun separately. All three coordinators positively
reconciled their original child admissions, results and disposals for 99
commands, emptied their actor registries and released their leases. All three
prepared the same inputs and byte-identical outputs. The direct controller
invocation used the five documented files with `--test-concurrency=1` and
exited 0. Its unmodified TAP is retained.

[Source scope](source-scope.json) compares the current build inputs with the
previous T9 audit. The two changed inputs are the T4 recovery code and its
regressions. The local steering-file edits predate this work, are outside
`BUILD_INPUTS`, and were excluded from the implementation commits and guest
checkouts. The previous relationship, fixture ownership and 32-subject maps
remain applicable. The T4 review correction and focused evidence are recorded
in [T4 recovery validation](../plan4-build-t4-recovery/README.md).

[Host regression results](host-regression.json) map every planned file to its
accepted current run and retain the failed attempts separately. The archive
contains the original TAP and closure journals. Fresh native qualification is
owned by T10, with the first attempts recorded in
[T10 evidence](../plan4-build-t10-recovery/README.md).

The T9 MCP response reached its five-minute client timeout. The daemon
completed the original validation call and recorded a pass with clean
typecheck at 2026-11-30T15:31:07.758Z in BUILD and TESTS revision 44.
[Registered evidence](registered-build-round.json) preserves the exact task
round and case results. The temporary command settings were restored.
