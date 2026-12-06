# Managed temp cleanup handover

## Resume point

Standalone story `ed2fcb00f4ba0ee8/s1` implements managed temp cleanup containment, bounded progress, and platform qualification. **Resume with T6 on macOS APFS.** T1–T5 are validated. T6 now has version-5 APFS ownership admission, fixture-only registered and complete-proof actors, an immutable underlying mountpoint guard, native interruption recovery, authority settlement and record retirement. Installed-runtime and production deployment qualification remain unfinished; production APFS cleanup stays disabled. See the T6 sections in QUALIFICATION.md. T7 depends on T6 and a separately delivered native Windows daemon.

The last validated story commit is `c22f5f12c07d7004aaeda09fc298458d11d420a1`. It is an ancestor of the source checkout's `origin/v2`. The T1–T5 test record has 27 passing mapped case results, including cases reused by more than one requirement. The LLD and plan are approved. The BUILD is still a draft awaiting the remaining tasks and human approval. The Linux checkout used for T1–T5 had no Darwin test host, and the available repository CI did not provide the APFS qualification fixture.

| Task | Status | Result |
| --- | --- | --- |
| T1 | Validated at `e7bb909f9` | Kernel-enforced broker boundary for native mutation. Shared roots and unqualified backends cannot delete. |
| T2 | Validated at `61c600d42` | Dedicated ext4 scope admission with durable volume identity, independent control state, and per-scope pressure. |
| T3 | Validated at `a68d47aa1` | Large registered entries progress in bounded batches under one durable claim. |
| T4 | Validated at `2d32c6586` | Persisted scope rotation and bounded, restartable discovery pages. |
| T5 | Validated at `c22f5f12c` | Retire exact recovery records only after durable settlement. Restart retries retirement, including after ext4 device renumbering. |
| T6 | Open | Both fixture actors and the public mountpoint guard pass 79 development cases, including 17 native cases and settlement/retirement faults. Complete supported-runtime and production deployment qualification before validation. |
| T7 | Waiting | Verify native Windows daemon lifecycle, IPC, and packaging delivery and T6 completion, then implement and qualify NTFS. |

The [approved plan](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/PLAN.md) defines task dependencies and exact test names. The [LLD](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md) defines the authority contract. After restoring the workflow records below, read [BUILD.md](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/BUILD.md) and [TESTS.md](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/TESTS.md). [QUALIFICATION.md](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/QUALIFICATION.md) describes the Linux fixtures and their evidence.

## Transfer the checkout and workflow records

Use a fresh checkout with full Git history on the destination. After fetching `origin/v2`, verify that it contains the baseline and both the baseline and the workflow range base are available. Start at the exact baseline if isolating qualification from newer changes. If building atop newer code, review the intervening changes before using the baseline's evidence.

```bash
git fetch origin v2
git merge-base --is-ancestor c22f5f12c07d7004aaeda09fc298458d11d420a1 origin/v2
git cat-file -t 690ecf038b9ac81a8826e2327d29e5bfc6b4ba49
git switch -c handover/managed-temp-t6-t7 c22f5f12c07d7004aaeda09fc298458d11d420a1
```

The Git checkout carries the approved design and plan and the code through T5. It does not carry all generated Story workflow records from the source working tree. From the **source repo root**, export the untracked Story records, rendered docs, and this handover into an archive under your home directory. Use a private transfer channel. Inspect the member list before copying it to the destination. The script fails if the key BUILD, TESTS, or build-start record is missing.

```bash
(
  set -euo pipefail
  umask 077
  story_dir=docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00
  archive="$HOME/insrc-ed2fcb00f4ba0ee8-handover.tar.gz"
  test -f .insrc/artifacts/BUILD-ed2fcb00f4ba0ee8-s1.json
  test -f .insrc/artifacts/TESTS-ed2fcb00f4ba0ee8-s1.json
  test -f .insrc/build-start/ed2fcb00f4ba0ee8-s1.json
  {
    git ls-files -z --others --exclude-standard -- \
      '.insrc/artifacts/*ed2fcb00f4ba0ee8*' \
      .insrc/build-start/ed2fcb00f4ba0ee8-s1.json "$story_dir"
    printf '%s\0' docs/handover/managed-temp-cleanup-t6-t7.md
  } | tar --null -czf "$archive" -T -
  tar -tzf "$archive"
)
```

This archive method is for the current working tree. If the untracked records have since been committed, use a Git ref that contains those commits. Check that all of these are present after transfer.

- `.insrc/artifacts/BUILD-ed2fcb00f4ba0ee8-s1.json`, `TESTS-ed2fcb00f4ba0ee8-s1.json`, and their log sidecars.
- The Story's ISSUE, EPIC, TASKS, and seven TASK records available in the archive or checkout.
- `.insrc/build-start/ed2fcb00f4ba0ee8-s1.json` with range base `690ecf038b9ac81a8826e2327d29e5bfc6b4ba49`.
- The tracked LLD and PLAN artifact JSON and Markdown, plus the generated BUILD and TESTS Markdown and sequence diagram.

On the **destination repo root**, list the archive first and extract into the fresh checkout with `tar -xkzf "$HOME/insrc-ed2fcb00f4ba0ee8-handover.tar.gz"`. The keep-existing-files flag surfaces overlaps. Reconcile any conflicting workflow records before proceeding. Keep canonical artifact bytes and history intact. Review the [workflow guide](../workflow.md) if the destination daemon does not pick up the transferred records.

The old `/tmp/.insrc/...` evidence paths in QUALIFICATION.md are source-machine paths. Preserve a separate copy of any historical logs you need. Use fresh fixtures, control directories, and repo registration on the destination. Do not copy the live daemon databases, sockets, managed temp ownership registry, broker seals, or quarantines between hosts. Project temp identity derives from the full project path and changes if the checkout path changes.

## Destination setup

Use Node 22.22.1 or a later Node 22 version for development. Use the verified release-owned runtime when qualifying an installed distribution. Provision disposable VM disks or disk images and an independent writable control store with space to persist journals even when a fixture volume fills. Keep the repo, daemon state, and VM system disks outside every fault fixture. Use an isolated guest and separate VM snapshots for pressure tests versus interruption tests. Retain evidence outside the fixture before reverting it.

On the machine driving MCP, install the destination checkout's dependencies, build, and register the checkout with its insrc daemon. Wait for indexing. Point MCP calls at the destination absolute repo path. A Linux controller can coordinate tests inside a guest, provided each native live run uses the real guest kernel and filesystem and records the exact source build.

```bash
node --version
npm ci
npm run build
npx --no-install tsc --noEmit
```

Use the repository [test coordinator](../testing.md) for test selection and logs. An optional Linux baseline rerun uses `src/daemon/__tests__/managed-temp-broker-guest.test.ts`. It needs QEMU x86-64, the Linux 7.0.0-44-generic x86-64 boot image via `INSRC_MANAGED_TEMP_GUEST_KERNEL`, static BusyBox, a C compiler with static libc, `cpio`, `gzip`, and `mke2fs`. Run that fixture on Linux. The previous T1–T5 results remain recorded on the commits listed above.

## Code map

| Area | Entry points and useful references |
| --- | --- |
| Authority and durable binding | [managed-temp-ownership.ts](../../src/shared/managed-temp-ownership.ts), [managed-temp-authority.ts](../../src/shared/managed-temp-authority.ts), [managed-temp-ext4.ts](../../src/shared/managed-temp-ext4.ts) |
| Pressure, sweep, discovery, and checkpoint | [managed-temp-policy.ts](../../src/daemon/managed-temp-policy.ts), [managed-temp-sweep.ts](../../src/daemon/managed-temp-sweep.ts), [managed-temp-discovery.ts](../../src/daemon/managed-temp-discovery.ts), [managed-temp-stability.ts](../../src/daemon/managed-temp-stability.ts) |
| Native invocation and durable settlement | [managed-temp-removal.ts](../../src/daemon/managed-temp-removal.ts), [managed-temp-recovery-records.ts](../../src/daemon/managed-temp-recovery-records.ts), [managed-temp-retirement.ts](../../src/daemon/managed-temp-retirement.ts) |
| Existing Linux native backend | [main.c](../../src/native/managed-temp-removal/main.c), [ext4-broker.h](../../src/native/managed-temp-removal/ext4-broker.h), [ext4-batch.h](../../src/native/managed-temp-removal/ext4-batch.h), [discovery.h](../../src/native/managed-temp-removal/discovery.h) |
| Existing Darwin daemon lifecycle | [darwin-lifecycle.ts](../../src/shared/darwin-lifecycle.ts), [identity.c](../../src/native/darwin-lifecycle/identity.c), [insrc-daemon-supervisor.ts](../../src/bin/insrc-daemon-supervisor.ts) |
| Darwin observation and broker/actor fixture | [darwin.c](../../src/native/managed-temp-removal/darwin.c), [darwin-tree.h](../../src/native/managed-temp-removal/darwin-tree.h), [darwin-broker.h](../../src/native/managed-temp-removal/darwin-broker.h), [darwin-batch.h](../../src/native/managed-temp-removal/darwin-batch.h), [darwin-proof.h](../../src/native/managed-temp-removal/darwin-proof.h), [managed-temp-apfs.ts](../../src/shared/managed-temp-apfs.ts); broker provisioning is disabled in release builds |
| Regression fixtures | [Linux broker guest](../../src/daemon/__tests__/managed-temp-broker-guest.test.ts), [sweep tests](../../src/daemon/__tests__/managed-temp-sweep.test.ts), [policy tests](../../src/daemon/__tests__/managed-temp-policy.test.ts), [removal tests](../../src/daemon/__tests__/managed-temp-removal.test.ts), [ownership tests](../../src/shared/__tests__/managed-temp-ownership.test.ts) |

## T6 execution and acceptance

Latest actor source is `21ac13b19`, following admission `4643a7b3f`, registered actor `8e885e45b`, interruption matrix `eae96561d` and ordinary cleanup `65bcb2ac9`. The newest evidence is `S001/evidence/t6-apfs-complete-proof-2026-12-05/`: 79 cases passed without failures/skips, including 17 native macOS cases. Earlier admission, actor and ordinary-sweep evidence remains historical. These are not T6 acceptance results. The native fixture needs its explicitly selected root-capable macOS guest agent and serial guest admission. The available VM is Intel macOS 15.8.3; installed Darwin x64 runtime policy remains disabled. The tracked prerequisite `fdc04e1480935f0b/s1` has an approved LLD and was admitted for build. Its clean Intel native prequalification failed on 2026-12-06: real npm ci and full build passed, but LanceDB 0.40.0 provides no Intel macOS native package. Four other native loads and all 30 lifecycle identities passed. See [Intel qualification evidence](../plans/node-runtime-evidence/qualification-darwin-x64.md). Public Intel policy remains disabled. Follow-up found the image’s existing Intel LanceDB 0.40.0 build at `/Users/subho/.insrc-intel-lance/native/lancedb.darwin-x64.node`. All five native loads and disposable write/search/reopen checks pass with that binary, both via explicit native-path selection and temporary normal package resolution. Use it for further VM qualification; fresh deployment selection/delivery remains unproven. No runtime promotion or T6 validation is implied. The two packaging defects `56d12aaaf9957c6e` and `0eb00c171c3ce21f` are fixed and human-approved.

Continue with installed-runtime qualification, then production provisioning and deployment proof. Registered and unregistered actors are both implemented behind explicit `apfsFixture: true` with a supplied fixture binary. Version 3 registered and version 4 complete-proof journals share settlement-backed version 2 retirement markers and a single root seal. Production provisioning/capability/default recovery remain disabled. Preserve this boundary until supported deployment qualification passes. The immutable underlying public mountpoint is root-owned mode 000 with SF_IMMUTABLE; it stays guarded throughout public/private volume handoff. Ordinary registered cleanup and exact retirement continue in the same sweep pass. See the latest QUALIFICATION.md section for interruption outcomes, fixture clock limitations and retained evidence.

1. Read the build guide and get the task-specific prompt with `insrc_build_step` phase `implement`, target `s1/t6`, epic hash `ed2fcb00f4ba0ee8`. Supply the destination repo path. Verify T1–T5 are still recorded as passed and the plan is approved.
2. Identify the supported Darwin VM/runtime and build the native probe there. Use a disposable APFS container with a quota-limited managed volume and a sibling volume that can fill the container independently. Create an independent control store. Capture OS build, architecture, Node version, actor build fingerprint, APFS volume and container identities, mount identity, and fixture layout.
3. Implement volume binding and pressure sampling using verified identities before accepting counters. Exercise healthy headroom, scope quota pressure while the container has space, and shared-container pressure while the scope has quota headroom. Check remount/restart identity and replacement during sampling. Represent missing or invalid telemetry as unavailable. Check the strict greater-than-85-percent policy separately from the quota and container allocation fixtures.
4. Prove mandatory writer exclusion on the native platform before wiring destructive authorization. The Linux broker seals a separate writer mount through a Linux-specific kernel API. Darwin lifecycle process identity and observation provide useful plumbing, but a Darwin mutation boundary remains to be established. Test writable file descriptors and retained directory handles from before the boundary transition. The acceptable outcomes are a safe busy refusal or kernel-enforced exclusion throughout mutation. Also exercise replacement, an unexpected writable exposure, and a nested foreign mount. Keep original and substitute payloads available for exact checks after each test.
5. Interrupt the actor or worker around quarantine, durable progress, receipt publication, and settlement. Verify the old actor drains before recovery. Demonstrate recovery on the original verified volume and preservation of ambiguous claims, remaining payload, and recovery records. Verify durable settlement precedes retirement. Keep APFS mutation disabled until recorded qualification for the exact target.

The task has these exact validation test names.

- `integration: APFS scope verifies volume identity and accounts for quota and container pressure`
- `live: macOS APFS qualification with quota and shared-container pressure`

## T7 execution and acceptance

Before implementation, find the completed native Windows daemon work and record its commits, packaging evidence, lifecycle tests, and IPC tests. A Windows VM or an IDE-side Windows path alone does not establish daemon support. The source checkout had no verified implementation of this prerequisite. The tool may return an implement prompt without enforcing the platform dependency, so check the approved plan and evidence before any edit. If native Windows daemon work is still missing, keep T7 blocked and track that prerequisite separately.

Once T6 is validated and the Windows prerequisite is satisfied, request phase `implement` for `s1/t7`. Qualify a disposable dedicated NTFS volume using the supported Windows daemon/runtime. Verify durable volume and file identities, same-volume and cross-volume junctions or other reparse points, mount substitution, retained writer handles and writer exclusion, worker replacement, and restart-safe recovery. Where the build supports VHDX provisioning, keep host backing-volume pressure distinct from NTFS scope pressure and qualify both. Start with dedicated native NTFS because VHDX support is optional in the plan. Keep Windows mutation disabled until recorded qualification.

The task has these exact validation test names.

- `integration: NTFS scope rejects reparse escapes and preserves claims across worker replacement`
- `live: Windows NTFS qualification after native daemon support`

## Cross-platform invariants and submission

- Keep a persistent binding per admitted scope outside the payload. Bind the actor to the approved deployment and current backing volume, and verify it again on access and restart. A filesystem name, a path check, or a mount identity alone cannot prove containment.
- Route writers on dedicated scopes through the broker. Existing direct-write scopes stay observation-only. Busy writers may delay cleanup during pressure. Shared or unknown scopes, changed identities, unresolved claims, and foreign mount or reparse boundaries stay protected.
- Retain the hourly default sweep, configurable retention of 1 hour for scratch, 1 day for caches and 7 days for evidence, and ordinary cleanup of eligible registered data. Pressure is strictly above 85 percent. Unregistered candidates still require comparable complete observations at least 24 hours apart. Notification failures cannot change eligibility or cleanup behavior.
- Keep one claim for a registered tree across bounded passes. Record exact intent and protect ambiguous recovery state. Preserve pins, leases, launch ownership, and legacy fences. Only the authority may settle a claim after verifying the exact final state. Retire only verified records after durable settlement.
- Use the build guide's test mapping. For each planned test pass its exact name and the repository-relative test file and exact declared title. If the daemon cannot run a live test in the native guest, use `reported: { result, evidence }` after the actual run. Save the guest run ID, exact commit and binary fingerprint, fixture identities, logs, and expected-versus-observed outcomes. Record platform enablement in [QUALIFICATION.md](../standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/QUALIFICATION.md) only when those outcomes pass. Evidence should be readable from the continuation machine.
- Use `Insrc-Story: ed2fcb00f4ba0ee8/s1` at the end of every implementation commit message. Run type checks and targeted regressions before `insrc_build_step` phase `validate`. Check TESTS and BUILD records for passed cases and all seven tasks. After all tasks pass, follow `insrc_present` and obtain explicit human approval for the specific BUILD through `insrc_workflow_approve`.
