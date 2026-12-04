# S8 T3 lifecycle fixtures

The retained phase runner accepts `mode` (`bundle` or `dev`) and
`lifecycleScenarios` (one or more IDs below). It resolves each selected row to
exact case titles in the existing installer tests, passes the file and name
filters to the canonical coordinator, and records the named TAP results and
hashed log copies in `phase.json`. A scenario needs a passing result for every
mapped case and a complete exit for each file. These reports describe fixture
behavior in the selected environment. T6 requires independent guest and
release identity evidence for a target verdict.

| Scenario ID | Fixture behavior |
| --- | --- |
| `install-upgrade-private-node` | Initial terminal installation, exact predecessor and successor for the chosen mode, verified private runtime and ordinary cold start. |
| `graceful-stop-restart` | Matching owner readiness, acknowledgement followed by exact wrapper exit, and recovery of a retained restart. |
| `migration-retry` | Same-operation retry, verified journal and retained hook stages in order, with no repeat of an already validated prefix. |
| `dependency-consent` | Ready, stopped, missing and unavailable Ollama states, side-effect-free decline, explicit install permission and recommendation-only coding CLIs. |
| `archive-journal-offer-and-owner-faults` | Bundle digest failure or dev source mutation, malformed migration data, stale offers, duplicate terminal ownership, quoted Unicode paths and retained launch receipts. |
| `native-immediate-exit` | Native macOS ARM64 immediate exit with proof that the C `atexit` hook was bypassed. |
| `native-immediate-store-reopen` | Real LMDB and LanceDB contents survive graceful and native immediate shutdown followed by activation. |
| `linux-immediate-refusal` | The Linux fixture observes explicit immediate refusal and the original graceful owner completing. |

Linux immediate exit is unavailable. Linux refusal has its own scenario.
Translated execution cannot supply native evidence, and Windows scenarios
remain deferred.

## Controlled macOS ARM64 replay

The mapping tests passed in coordinator run
`fdcde774-e72a-4d85-80a6-42c24421e8fe`. The bundle replay
`8a9e4a72-6188-4aad-862e-49014f739b8c` passed all seven selected fixture
rows and 24 TAP cases across 12 files. It includes actual native immediate
exit and real LMDB and LanceDB reopen on the host. All commands closed under
the canonical coordinator and the protected installation sentinels match.
The run retains 16 hashed files at `/private/tmp/q3.xZ2NIX/bundle/e/phase.json`.

The dev replay `ddd2f5b2-1e22-437c-b414-268f727247cf` passed all three
selected rows and 13 TAP cases across eight files. It covered the exact dev
predecessor and successor, cold start, interrupted upgrade and same-operation
retry, and the dev source-mutation, journal, and ownership cases. The
coordinator confirmed closure and matching host sentinels. Verified copies
of the eight file logs and four coordinator records are indexed at
`/private/tmp/q3.xZ2NIX/dev/e/phase.json`.

Both runs used controlled host fixtures. Their captured phase reports and
case results confirm scenario readiness. The guest baselines and exact
release artifacts remain part of T6.

## Target refusal and repeated recovery recheck

The focused coordinator run `ed1c9898-f36e-4374-900c-f5fe6684aead` passed six
cases across the scenario registry, lifecycle peer, and migration hook files.
The dedicated refusal case exercised the production Linux capability gate
inside the isolated daemon fixture on macOS. The manager's operation and
daemon identity stayed unchanged with the data lease held after immediate
refusal. The graceful owner completed that same operation and released the
lease. The case uses the actual process platform when run on Linux in T6.

The repeated-recovery case exercised check, run, and test in the migration
process. An initial run was interrupted after mutation and a first retry
failed validation. A second retry completed the original operation. The
validated first hook ran once, its journal record stayed identical, and both
earlier attempt receipts remained byte-for-byte unchanged. The case is mapped
to both delivery modes for the combined run.
