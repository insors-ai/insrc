# Managed temp cleanup handover

## Resume point

Standalone story `ed2fcb00f4ba0ee8/s1` implements managed temp cleanup containment, bounded progress, and platform qualification. **T6 is validated; resume at the T7 prerequisite check.** T1–T5 remain validated. T6 now has version-5 APFS ownership admission, qualified registered and complete-proof actors, an immutable underlying mountpoint guard, native interruption recovery, authority settlement and record retirement. An explicit root-provisioned Intel deployment now has native release-path qualification; T6 passed its tracked build-validation gate on `c68d76a85`. Unprovisioned deployments remain disabled. See the T6 sections in QUALIFICATION.md. T7 depends on T6 and a separately delivered native Windows daemon.

T6 was validated on local commit `c68d76a85`; source is `6f1d11507`. The earlier T1–T5 baseline `c22f5f12c07d7004aaeda09fc298458d11d420a1` is an ancestor of the source checkout's `origin/v2`. Fetch or transfer the newer T6 commits and workflow records before continuing; no push is implied. The T1–T5 test record has 27 passing mapped case results, including cases reused by more than one requirement. The LLD and plan are approved. The BUILD is still a draft awaiting the remaining tasks and human approval. The Linux checkout used for T1–T5 had no Darwin test host, and the available repository CI did not provide the APFS qualification fixture.

| Task | Status | Result |
| --- | --- | --- |
| T1 | Validated at `e7bb909f9` | Kernel-enforced broker boundary for native mutation. Shared roots and unqualified backends cannot delete. |
| T2 | Validated at `61c600d42` | Dedicated ext4 scope admission with durable volume identity, independent control state, and per-scope pressure. |
| T3 | Validated at `a68d47aa1` | Large registered entries progress in bounded batches under one durable claim. |
| T4 | Validated at `2d32c6586` | Persisted scope rotation and bounded, restartable discovery pages. |
| T5 | Validated at `c22f5f12c` | Retire exact recovery records only after durable settlement. Restart retries retirement, including after ext4 device renumbering. |
| T6 | Validated on `c68d76a85` | Release source `6f1d11507`; final corrective run 65/65, gate typecheck clean and 12/12 mapped cases pass. All three acceptance checks satisfied for the explicitly provisioned Intel profile. |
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
| Darwin observation and broker/actor fixture | [darwin.c](../../src/native/managed-temp-removal/darwin.c), [darwin-tree.h](../../src/native/managed-temp-removal/darwin-tree.h), [darwin-broker.h](../../src/native/managed-temp-removal/darwin-broker.h), [darwin-batch.h](../../src/native/managed-temp-removal/darwin-batch.h), [darwin-proof.h](../../src/native/managed-temp-removal/darwin-proof.h), [darwin-deployment.h](../../src/native/managed-temp-removal/darwin-deployment.h), [managed-temp-apfs.ts](../../src/shared/managed-temp-apfs.ts); release admission requires the exact protected root deployment |
| Regression fixtures | [Linux broker guest](../../src/daemon/__tests__/managed-temp-broker-guest.test.ts), [sweep tests](../../src/daemon/__tests__/managed-temp-sweep.test.ts), [policy tests](../../src/daemon/__tests__/managed-temp-policy.test.ts), [removal tests](../../src/daemon/__tests__/managed-temp-removal.test.ts), [ownership tests](../../src/shared/__tests__/managed-temp-ownership.test.ts) |

## T6 execution and acceptance

APFS actor foundations are `21ac13b19`; the release deployment is implemented at `6f1d11507`. Current evidence is under `S001/evidence/t6-apfs-release-matrix-2026-12-06/` and `t6-apfs-release-qualified-2026-12-06/`. The full matrix records 78 passes and two subsequently corrected failures; the final explicit-title run records 65 passes with no failures/skips. It includes all 62 host cases plus native pressure, complete-proof receipt recovery and qualified default cleanup. The other interruption cases passed with the byte-identical fixture actor. The native fixture uses the root-capable guest agent serially and the authenticated owned Node 22.22.1 distribution. The VM’s existing x86_64 LanceDB 0.40.0 build has already passed all five native loads and disposable vector persistence checks. Public Intel installer promotion remains a separate unfinished runtime Story `fdc04e1480935f0b/s1`. The packaging defects `56d12aaaf9957c6e` and `0eb00c171c3ce21f` are fixed and human-approved.

Latest release implementation is `6f1d11507`. The protected-image/root-helper profile `macos-24H241-x86_64-apfs-v1` now qualifies the exact native Intel macOS 15.8.3/Node 22.22.1 backend through explicit root provisioning. Missing/revoked/mismatched records and other runtimes remain disabled. See the final QUALIFICATION.md section for root provisioning, record/image/helper relationships and exact test outcomes. The full matrix records 78/80 passes; its empty-scope drain regression and retirement wrapper timeout were corrected, and the final run records 65/65 passes with no skips/failures. It repeats pressure, complete-proof receipt recovery and the qualified default remover; the other interruption cases passed with a byte-identical fixture actor. Public Intel installer policy is a separate unfinished runtime Story. T6's final tracked build-validation gate passed on `c68d76a85`: typecheck clean, 12/12 mapped cases pass and all three acceptance checks satisfied. See `evidence/t6-apfs-release-qualified-2026-12-06/build-validation.json`. The VM shut down cleanly after qualification; detached pressure images remain preserved on the host with SHA256 receipts. The Story BUILD remains draft until T7 and human approval.

The following sequence records the T6 procedure for future requalification. T6 is already validated on the commits above.

1. Read the build guide and get the task-specific prompt with `insrc_build_step` phase `implement`, target `s1/t6`, epic hash `ed2fcb00f4ba0ee8`. Supply the destination repo path. Verify T1–T5 are still recorded as passed and the plan is approved.
2. Identify the supported Darwin VM/runtime and build the native probe there. Use a disposable APFS container with a quota-limited managed volume and a sibling volume that can fill the container independently. Create an independent control store. Capture OS build, architecture, Node version, actor build fingerprint, APFS volume and container identities, mount identity, and fixture layout.
3. Implement volume binding and pressure sampling using verified identities before accepting counters. Exercise healthy headroom, scope quota pressure while the container has space, and shared-container pressure while the scope has quota headroom. Check remount/restart identity and replacement during sampling. Represent missing or invalid telemetry as unavailable. Check the strict greater-than-85-percent policy separately from the quota and container allocation fixtures.
4. Prove mandatory writer exclusion on the native platform before wiring destructive authorization. The Linux broker seals a separate writer mount through a Linux-specific kernel API. The qualified Darwin boundary uses root-private backing storage, immutable underlying writer anchors and non-forced unmount; re-establish its evidence on a changed target. Test writable file descriptors and retained directory handles from before the boundary transition. The acceptable outcomes are a safe busy refusal or kernel-enforced exclusion throughout mutation. Also exercise replacement, an unexpected writable exposure, and a nested foreign mount. Keep original and substitute payloads available for exact checks after each test.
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
