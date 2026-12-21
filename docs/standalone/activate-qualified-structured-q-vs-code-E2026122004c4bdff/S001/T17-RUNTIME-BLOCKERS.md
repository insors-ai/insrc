# T17 installed-runtime permission decision

Recorded 2026-12-21 UTC. Initial refusal recorded before modification. The user subsequently authorized the concrete hardening proposal with “go ahead”. Authentication, MCP configuration and user chat stores remain unchanged.

## Current evidence

- Canonical run `eabcd3e4-f353-4aa7-9ad3-ce1b7b92ce09`: Claude passed its one outer test, both native inner tests, every outcome/recovery record, and positive namespace waitpid ECHILD closure. Codex and Vibe failed runtime measurement before any provider call; neither is qualified.
- Claude outcomes: `evidence/T17/claude/run-71082863-d92f-4c81-ab10-8d0ec3f92efa/`. Recovery/independent permission: `evidence/T17/claude/run-593d21c6-a21a-47b3-ae3f-d0097b4788cb/`.
- Targeted harness and release-policy regression run `4d2c7407-7667-4397-9cb3-4d70a27f2931`: 5/5 passed, zero fail/skip/cancel, complete coordinator cleanup.
- Earlier run `6f98a246-b49a-40fa-9e86-44f7d605e058` was deliberately cancelled after identifying premature harness disposal before the final ordinary queue commit. Its native namespace reported root exit 1, adopted child exit -15, waitpid ECHILD, and canonical cleanup confirmedClosed=true. It does not count as passed.
- Harness now waits separately for its own completed session queue lease and queued/retrying/processing rows to settle before disposal. Imported sessions stay held. This change affects test code only.

## Refusal

`qa-runtime-preparation.ts` requires `(stat.mode & 0o022) === 0` for measured non-symlink files/directories. The installed npm/uv layouts contain group-writable artifacts. This policy is also documented in T12-RUNTIME-PREPARATION.md. Removing the check would change the runtime admission guarantee.

| Runtime | Group/other-writable entries | Shared hardlinked files | Shared file bytes |
| --- | ---: | ---: | ---: |
| Codex | 63 | 0 | 0 |
| Vibe | 9,210 | 6,123 | 437,309,287 |

All refused entries are currently owned by uid1000. Typical modes are directory/executable775 and file664. The exact paths, observed owners, modes, link counts, sizes and proposed modes are retained losslessly in `T17-RUNTIME-PERMISSIONS.json.gz`. The interpreter/system-library domains were inspected too; no blanket root-library permission change is proposed.

## Authorized environment operation — applied

Keep runtime admission unchanged. Remove only group/other-write bits from the inventoried installed runtime entries (775→755, 664→644; preserve other existing bits). For Vibe shared hardlinked files, first create verified byte-identical independent copies and atomically replace only the installed environment path, then harden the independent inode; do not chmod shared uv cache inodes. Recheck path/inode/owner/link-count/mode/bytes before each operation and refuse drift. Retain exact original observations, content hashes and recovery copies. Do not alter CLI/auth/MCP configuration or invoke package upgrades.

These are global CLI installations outside the checkout. Obtain explicit user authorization before modifying them. After authorization and application, remeasure actual installed runtime closures and rerun all three vendor qualifications serially; no prior refused result or stale runtime digest counts as qualification. Further unsupported layouts or native failures remain unqualified and require investigation.

T17 remains open. T18 installed-Code verification and T19 final freeze/human BUILD approval have not been completed. No production install or real user migration has been performed.

## Applied evidence

The user-authorized operation completed successfully: 9,273 entries hardened, including 6,123 independent Vibe replacements. All inventoried file bytes were verified unchanged after application. `T17-RUNTIME-HARDENING.json` records recovery location and manifest/journal hashes; the lossless operations journal is retained in `T17-RUNTIME-HARDENING-OPERATIONS.jsonl.gz`. Original recovery copies remain private outside the checkout. Full runtime remeasurement and fresh serial native qualification are still required.
