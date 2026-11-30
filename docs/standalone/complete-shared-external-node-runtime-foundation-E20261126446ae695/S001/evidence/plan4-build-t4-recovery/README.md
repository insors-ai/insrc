# T4 interrupted runtime publication recovery

Source `24f81149b95b4535b3bfe1d6fe735647c3b14d19` gives recovery the same overall
work allowance as fresh publication. Each content verification keeps its own
read deadline, and caller cancellation still reaches the complete operation.
Filesystem errors inspecting the canonical entry produce actionable
`runtime-invalid` guidance and preserve the original cause.

The clock-controlled test starts after an actual native rename. A new
controller verifies the root-write state and the sealed state, each taking
three quarters of the read allowance. Recovery uses no network, seals only the
root, and preserves the original inode. The stat-error test exercises both
initial acquisition and direct finalization with an injected access denial.

## macOS ARM64

| Coordinator run | Result |
| --- | --- |
| `da57a42a-a807-450a-a7bf-a8dc7ac81791` | The regression reproduced `resource-close-uncertain` before the fix. |
| `78ae74c2-c329-4cdd-b34b-6083b7d0fc67` | The same case passed with the work deadline correction. |
| `a5eb1930-0963-488c-a452-2b0768976088` | On the final source, all 12 runtime-install tests passed and the daemon registered T4 as passed with clean typecheck. |
| `bd24e655-9918-4cc6-b521-a12bd64696f6` | All 22 adjacent controller, runtime-store, and deadline tests passed with owned-group cleanup. |

Both final-source runs used Node 22.23.2 and input fingerprint
`7cfa276886a4c05a616da1dbc3e00b26ebcab93d13522e39f7fe044f361d68b2`.
Their coordinators confirmed closure without cleanup errors. The first daemon
attempt supplied the TAP reporter twice. A temporary adapter deduplicated the
reporter on retry while keeping the canonical test coordinator. The MCP
response timed out at five minutes. The daemon completed the run and recorded
a pass in the T4 task ledger at 2026-11-30T11:25:49.126Z. BUILD and TESTS
advanced to revision 42. The original repo command settings were restored and
verified.

## OrbStack Linux ARM64

Run `4c13dd70-215c-4b2c-9987-89927e639052` used Node 22.22.1, npm 10.9.4,
and the slow-VM profile in a fresh checkout on the USB-backed VM. The same
input fingerprint matched the macOS runs. Both focused cases passed and the
original foreground OrbStack command exited zero. The coordinator confirmed
owned-group cleanup with 10 child results and released its lease.

[`linux-run.tar.gz`](linux-run.tar.gz) contains the original TAP, coordinator
results, build fingerprints, and cleanup records. Its SHA-256 is
`e9cb6deeb40dfd52f27a4bf062e216eddff33da3725e71d7b31ad9215610926b`.

## Story approval

The prior full native qualification remains pinned to
`c7fbec58ee2abbaff6ae19d92d3ba72462587d1f`. Final Story approval and S4 handoff
require the current-source Story regression and Task 10 native qualification.
