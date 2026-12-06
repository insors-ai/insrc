# T1 native mutation qualification

The Linux fixture broker runs `remove-guarded` only on a separate filesystem with a distinct writer view. It holds the cleanup lock, pins both mounts, rejects unexpected exports in its mount namespace, and seals the writer view before it forks the cleanup actor. The actor checks the seal before rename, each unlink, and receipt publication. The broker waits for the child, and Linux kills the child if its broker dies. The writer view remains sealed after the transaction, including on interruption. The shipped actor reports observation-only and disables the fixture operation.

The original socket-grant prototype was replaced. Its Docker run is retained below as historical evidence.

The test of the guarded-path prototype used Docker 29.1.3 on Linux x86-64 7.0.0-44-generic with the `gcc:14-bookworm` image. The two containers had no network, all capabilities dropped, and no access to host payload paths. The actor container held a writable dedicated tmpfs mount and the writer container held a read-only mount of the same files. The broker socket and control evidence were private to the actor container. That run compiled the source at `d6b5b0ee5` without the legacy fixture macro. Test hooks paused or interrupted the binary without supplying its authorization.

- A denied broker grant preserved the payload and produced no receipt.
- The competing writer could read the same inode and could neither overwrite nor rename through its held directory handle.
- The release actor completed under the live grant and wrote the exact receipt.
- Interruption after the first unlink preserved the remaining file. Fresh guarded recovery refused the incomplete quarantine and left no receipt.
- Both containers and their temporary volume were removed.

Docker output is recorded at `/tmp/.insrc/guarded-release-GJ7FZE/results.log`.

## Ext4 writer-mount handoff

The native `seal-writer` operation verifies that the actor mount and writer mount have distinct mount IDs and expose the same root inode of a dedicated filesystem. It applies `MOUNT_ATTR_RDONLY` to the writer mount and verifies that the original mount paths still resolve to the held mounts. The actor mount stays writable. The operation does not grant removal.

A disposable QEMU guest booted Ubuntu Linux 7.0.0-44-generic and mounted a fresh 32 MiB ext4 image. The release helper rejected swapped mount identities and returned busy with a writable file descriptor open on the writer mount. After that descriptor closed, the helper sealed the writer mount. A held directory descriptor still allowed reads, while overwrite and rename failed. The actor could unlink through its writable mount. The guest and its disk image were removed after the run. The [native handoff log](/tmp/.insrc/native-broker-vm-mSyHWF/native-handoff.log) and source digest remain in the test evidence directory.

The integration test boots a disposable QEMU guest on the same kernel with a newly formatted 32 MiB ext4 disk, private mount propagation, and separate writer and actor mounts. It exercises the compiled broker and actual kernel operations with no network or host filesystem mounts. The broker rejects a third writable alias and refuses cleanup while a writable descriptor is held. Once the actor stages the tree, a competing writer with a retained directory descriptor can read its original data and cannot overwrite or rename it. Killing the broker leaves the writer seal in force, drains the stopped actor, and preserves quarantine without a receipt. A fresh transaction recovers the original tree and publishes a receipt. The test then substitutes a nested mount and verifies that the actor preserves both the original tree and the independent file. See `src/daemon/__tests__/managed-temp-broker-guest.test.ts` and the [initial guest log](/tmp/.insrc/native-broker-t1-vtHr7Icn/guest.log).

To run guest qualification locally, set `INSRC_MANAGED_TEMP_GUEST_KERNEL` to a readable Linux 7.0.0-44-generic x86-64 boot image and run `npm test -- src/daemon/__tests__/managed-temp-broker-guest.test.ts`. The runner also looks for `vmlinuz-7.0.0-44-generic` in the project's managed temp directory. The test requires QEMU x86-64, a static `/usr/bin/busybox`, a C compiler with static libc, `cpio`, `gzip`, and `mke2fs`. Build validation requires the guest test to run and pass.

T2 owns production provisioning and authority admission. Its provisioner must own each writable exposure from creation, including control over exports into other mount namespaces. The broker's namespace-local check detects unexpected mounts that it can see. Existing direct-write scopes remain observation-only.

The user accepted that a busy scope can defer cleanup even under disk pressure. If an active writer prevents the broker from sealing a mount, the sweep preserves the payload and its claim, records the busy reason, and retries on a later scheduled sweep. Pressure alerts and cleanup of other eligible scopes continue. Pressure does not override writer exclusion.

## T2 dedicated ext4 admission

One private registry record binds the project or daemon scope to the UUID returned by the mounted ext4 filesystem, plus its root inode. Initial admission requires an explicitly supplied matching UUID and a fresh dedicated volume. Each open and discovery pass verifies the filesystem and its visible mount layout before trusting the scope. Mount IDs are sampled for the current sweep. If the kernel changes the device number while a claim is pending, the old claim and journal stay protected. Earlier registry readers reject version 4 records and keep their claims fenced.

The sweep samples each admitted ext4 filesystem independently of the shared temp parent. The authority verifies the root through the same deployed broker that performs cleanup. The release build refuses direct mutation and direct ext4 admission. A dedicated scope becomes eligible only when its live broker and recorded UUID agree.

### Supported Linux ext4 deployment

Use an isolated x86-64 Linux appliance running kernel 7.0.0-44-generic. Its trusted boot configuration includes `sysctl.user.max_user_namespaces=0`, which the kernel applies before starting userspace. The broker checks both that boot setting and the live limit. The appliance supervisor keeps mounts private, runs the root broker and its unprivileged daemon and writers in the appliance's initial mount and user namespaces, and reserves the block device for the broker. Root administration and the appliance supervisor are trusted. Use another deployment only after qualifying its complete writer boundary. [Linux kernel boot parameters](https://docs.kernel.org/admin-guide/kernel-parameters.html)

The broker starts before the daemon and writers. It takes a root-only, unmounted ext4 block device, the empty private scope mountpoint at the authority-resolved path, the authority state directory, and the daemon's numeric UID and GID. Use a separate block device per scope. The daemon UID must own the empty scope directory. The release binary creates the private actor view, the writer view, and the protected local socket. One root supervisor process runs this command per dedicated scope.

```bash
out/bin/insrc-managed-temp-removal serve-ext4 "$EXT4_DEVICE" "$SCOPE_ROOT" "$AUTHORITY_STATE" "$DAEMON_UID" "$DAEMON_GID"
```

For first admission, run the following from the built backend as the daemon user. Supply the UUID of the provisioned ext4 volume without hyphens. The authority validates the real UUID via the running broker and rejects legacy or nonempty scopes.

```bash
node --input-type=module - "$PROJECT_PATH" "$EXT4_UUID" <<'JS'
  import { daemonTempAuthority } from './out/daemon/managed-temp-resolve.js'
  import { ManagedTempOwnership } from './out/shared/managed-temp-ownership.js'
  const [project, uuid] = process.argv.slice(2)
  const authority = await daemonTempAuthority()
  const scope = project === '--daemon' ? await authority.daemonScope() : await authority.resolve(project)
  await new ManagedTempOwnership(authority, { leaseMs: 60_000 }).provisionDedicatedExt4(scope, uuid)
JS
```

The broker seals the sole writer view before it starts the cleanup actor. The actor drops privileges and receives the protected mount handle. The broker waits for exact actor exit before reopening writes. A busy writer defers the claim. Loss of the daemon connection stops and drains the actor. Loss of the broker stops the actor and may leave the writer view read-only. If the broker dies with its mounts still present, reboot the appliance to recreate the views from the original device. Pending claims and records stay outside those mounts.

The deployed-path VM test compiles the release binary, runs the root broker against two real ext4 devices, and calls the authority and remover as the unprivileged daemon user. It exercises ordinary writer file access, kernel namespace restrictions, busy retry and receipt-backed recovery, a retained writer handle, foreign mount rejection, independent pressure sampling, a changed mount ID, and refusal to settle old claims on a missing or substituted volume. The host daemon was outside the test VM. [Release qualification run](/tmp/.insrc/t2-release-proof-2ui9Mytz.tap)

## T3 registered cleanup batches

The sweep selects batches only for expired registered directories that exceed the complete subtree scan budget. It obtains one authority claim for the original directory. The broker verifies that directory's identity, seals the writer mount, and stages the whole directory in its claim quarantine. The native actor selects at most 128 postorder entries per batch, durably records their exact intent before removing them, and acknowledges progress only after syncing the volume. The remaining quarantined tree is the next batch's starting point. Settlement requires the final exact receipt and verified absence of both the original directory and quarantine. Pending scopes continue reporting their own disk pressure.

Keep `/var/lib/insrc-managed-temp` on persistent storage controlled by the appliance administrator. The broker stores one active writer seal per ext4 scope there, bound to the backing UUID, claim journal digest and original directory identity. After a broker restart, it creates the writer view read-only before exposing that view. New leases wait without reserving an entry while the scope is sealed. A busy writer defers a new claim before quarantine. If a batch leaves an unacknowledged intent, the claim and remaining files stay protected and the scope stays read-only. Preserve the broker and its persistent state during daemon rollback, and keep the broker on a version that understands pending seals.

The release VM test reclaims a 320-file registered tree under one claim across a broker restart with a changed mount ID. It verifies rejection of a substitute volume while that claim is active, rejects a competing pin, preserves unregistered data under pressure, and confirms that an ambiguous intent leaves its claim and remaining files in place. [T3 release qualification run](/tmp/.insrc/t3-exact-YcrrxaKI.tap)

## T4 scope discovery

After a full sweep pass, the shared checkpoint records its first admitted scope. The next pass starts at the following scope. Each scope owns one small discovery record outside its payload. The native helper reads up to 4,096 names and returns an opaque directory position and the next name as a witness. Resume verifies the witness, boot, unique mount ID, root inode and observed directory generation. Linux/ext4 is qualified for durable continuation. Filesystems without a verified continuation can still supply one bounded page. [Linux directory positions](https://linuxman7.org/linux/man-pages/man2/getdents.2.html)

The sweep saves pressure observations before acknowledging a page and rechecks the root generation before advancing. Invalid or stale cursors restart at the beginning. Physically replaced roots still require authority approval independently of discovery. The cursor records deferred coverage across pages and grants no eligibility. A full pressure checkpoint leaves unregistered payload protected and lets registered discovery continue. Dedicated ext4 scopes use the stability checkpoint for their own backing filesystem.

The release VM enumerates more than 4,096 ext4 names, opens the continuation in a new process, and compares the combined pages with the exact listing. The sweep then removes an eligible registered directory on the resumed page and rejects cursor acknowledgement after that removal changes the directory generation. Host integration tests also cover scope rotation, saved cursor corruption, root replacement, and a saturated pressure checkpoint. [Release VM test](/tmp/.insrc/t4-ext4-qualified-kHCbdKSo.tap) · [Focused regressions](/tmp/.insrc/t4-regressions-OvVIKHml.tap)

## T5 recovery record retirement

Before removing a claim from its scope registry, the authority prepares one durable retirement marker for that claim in the private `sweep-retirement` queue. The marker records the expected settlement revision and the identities of the exact recovery files. The reconciler authorizes retirement only after reopening the same scope under its guard, proving the claim absent at the recorded revision, and syncing the registry directory. A legacy written receipt can authorize retirement only with its exact journal and matching artifacts, verified scope identity, and positive absence of the claim, original target and quarantine.

Retirement pins the control and queue directories. It checks all surviving members before unlinking and syncs the control directory before removing its marker. A restart can finish unlinking an exact set after partial retirement. Replaced or mismatched files, live claims, and unknown receipts remain in place. A failed marker write leaves the authority claim and settlement evidence available for recovery.

The remover publishes the journal before its manifest for new single-pass claims. If interrupted before publication is complete, the authority can settle the unchanged claim only after verifying the original target and absent quarantine. For a legacy manifest-only interruption, retirement additionally verifies the manifest root row against that live claim before marking it for retirement. An unbound orphan manifest remains untouched.

The sweep examines bounded pages of both the retirement queue and legacy journals. Each scan keeps a separate control-directory position and verifies its next-name witness after restart. These positions are independent of payload discovery and provide no retirement authority.

Host integration exercises marker-write quota faults, interruption before authority commit and during retirement, both interrupted journal and manifest write orders, cursor continuation, and foreign record preservation. The release VM interrupts retirement, rebinds the same virtio ext4 disk under a different Linux device number, and verifies that its UUID-bound scope can finish retirement. An ambiguous batch still retains its recovery evidence. [Focused regressions](/tmp/.insrc/t5-handoff-host-FGb0RG2R.tap) · [Ext4 device renumbering test](/tmp/.insrc/t5-device-renumber-fC4YbOP1.tap)


## T6 APFS foundations — incomplete, 2026-12-05

T6 remains open. These results qualify observation and supporting primitives on a development VM; they do not qualify destructive APFS cleanup, authority settlement or production enablement. No T6 passing task result has been recorded. `ManagedTempRemoval.available`, actor drain and recovery still refuse Darwin, and the Darwin native helper returns status 7 for destructive modes.

The guest runs macOS 15.8.3 (24H241), x86-64, with development Node 22.22.1 and Xcode Command Line Tools. The repository's installed runtime policy currently enables Darwin arm64 and disables Darwin x64. This development evidence does not change that policy or qualify an installed Intel release.

The source baseline is `9073664e0dd613c6c15b6dde777567ba469f0a93`, plus the working-tree source recorded in [source hashes](./evidence/t6-apfs-foundations-2026-12-05/source-hashes.json). The guest test also records the digest of its compiled inputs and bundled TypeScript, native binary hashes, boot identity, APFS volume/container UUIDs, mount identity and disposable fixture paths. The Linux coordinator builds and typechecks the project once; native C and the bundled driver run on the guest's real APFS kernel.

[Coordinator results](./evidence/t6-apfs-foundations-2026-12-05/results.json) record 59 passing cases across six selected files, with no failed or skipped cases. The [native guest log](./evidence/t6-apfs-foundations-2026-12-05/managed-temp-apfs-guest.test.ts.tap) covers:

- A 2 GiB disposable container, a 64,000,000-byte quota scope and a sibling filler volume. Healthy usage is normal; filling the scope reports quota pressure with container space remaining; filling its sibling reports container pressure with scope quota headroom; removing the filler restores normal. The native volume identity is checked around telemetry. Pure tests separately verify the strict greater-than-85-percent threshold, sibling reserves, missing counters and identity substitution.
- Same-user process incarnation and comparable boot-scoped clocks, using the existing Darwin lifecycle helper. Host lifecycle tests additionally check platform refusal; their pass count does not mean all Darwin lifecycle paths ran on Linux.
- Descriptor-relative control publication, non-overwrite, symlink refusal, replacement-file refusal, queue creation and retirement through the original held directory after a pathname substitution. Original and substitute sentinel files are checked exactly.
- Two separate Node processes enumerate 5,000 APFS names in pages of 4,096 and 904, including a Unicode name exceeding 255 UTF-8 bytes. The combined set has 5,000 unique names; corrupt cursors reset and changed generations cannot be acknowledged.
- Non-forced unmount refuses a retained writable file, directory or writable mapping whose original file descriptor has closed. After references drain, a private mount handoff preserves the original volume. A root-private parent blocks ordinary writer access; competing mounts and unprivileged forced unmount fail. A nested foreign mount is refused, with both payloads preserved. These are boundary experiments, not tests of a finished broker or actor.

Darwin `telldir` indexes a stream-local libc table. A failed prototype also established that `getattrlistbulk` maintains its own per-open offset: a nonzero `lseek` does not restore its iteration. The tested cursor instead records a `readdir` kernel buffer base, bounded entry index, generation and next-name witness. A mismatched continuation resets safely. [Apple libc implementation](https://github.com/apple-oss-distributions/Libc/blob/main/gen/FreeBSD/telldir.c), [Apple kernel bulk attribute implementation](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/vfs/vfs_attrlist.c).

To reproduce using an explicitly selected root-capable macOS QEMU guest agent, with the guest account `subho`, development Node at the given path and disposable disk-image capacity:

```bash
PATH=/home/subho/.local/opt/node-v22.22.1-linux-x64/bin:$PATH \
INSRC_MANAGED_TEMP_APFS_GUEST_AGENT=/D/libvirt/images/macos-sequoia/macos-sequoia-agent.sock \
npm test -- src/daemon/__tests__/managed-temp-apfs-guest.test.ts \
  src/shared/__tests__/managed-temp-apfs.test.ts \
  src/shared/__tests__/managed-temp-ownership.test.ts \
  src/shared/__tests__/darwin-lifecycle.test.ts \
  src/daemon/__tests__/managed-temp-removal.test.ts \
  src/daemon/__tests__/managed-temp-sweep.test.ts
```

The fixture uses fresh disk images and external control state and detaches its images on normal completion. A guest guardian bounds and drains its shell process group on timeout. It preserves images and control evidence for inspection; it does not touch daemon databases. Guest-agent access is explicitly selected because the fixture runs native mount operations as root.

Remaining before T6 acceptance: persistent APFS scope/volume/quota binding; descriptor-relative candidate/subtree scans; qualified broker provisioning and writer exclusion throughout mutation; bounded actor progress and exact receipts; interruption/drain/recovery/settlement/retirement through the original authority claim; and end-to-end native evidence for the supported deployment. Admission must also handle APFS case aliases (or positively require a case-sensitive dedicated volume) so lexical overlap checks cannot authorize conflicting paths. Keep mutation disabled until all of these pass.

The additional [policy/stability run](./evidence/t6-apfs-foundations-2026-12-05/policy-stability-results.json) passed 12 cases with no skips or failures, bringing the focused checks to 71 passing cases.

Candidate packaging verification separately exposed a pre-existing `ERR_FS_CP_EEXIST` in its fixture's duplicate `scripts/source-selection-env.sh`; issue `56d12aaaf9957c6e` records that defect. The packaging suite has not passed in this checkpoint. Its failure predates the added Darwin helper fixture.


## T6 APFS authority observations — incomplete, 2026-12-05

[Run b5647197-c15c-459c-a259-d17e13a635d4](./evidence/t6-apfs-authority-2026-12-05/results.json) built/typechecked the source and passed 61 focused cases with no failures or skips. The [native log](./evidence/t6-apfs-authority-2026-12-05/managed-temp-apfs-guest.test.ts.tap), [prepared fingerprints](./evidence/t6-apfs-authority-2026-12-05/prepared.json) and [source hashes](./evidence/t6-apfs-authority-2026-12-05/source-hashes.json) retain the evidence against baseline `801ec57a5` plus the recorded changes. Guest: macOS 15.8.3 (24H241), x86-64, development Node 22.22.1.

The native root observation now uses `APFS2`, adding a positively known case-sensitivity capability. Dedicated root inspection requires case-sensitive APFS (APFSX); shared/default APFS can still supply pressure observations. Case-insensitive target inspection refuses cleanup eligibility because the authority's lexical overlap rule cannot safely distinguish its case aliases. Unicode-normalized target names use NFC at Darwin authority/discovery boundaries; existing noncanonical claim records remain fenced as unreadable rather than being rewritten. [Apple volume capability definitions](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/getattrlist.2.html).

Native target and subtree helpers retain each ancestor, refuse symlinks, foreign mounts, firmlinks, unsupported types and multiply linked regular files, and verify held and named metadata before returning. Observations use bounded frames and signed-64-bit timestamps; malformed or incomplete frames cannot become complete proofs. Bounded child enumeration persists routing progress separately from stability endpoints. These helpers observe metadata and cannot rename or unlink payloads.

The guest exercises the real authority on a case-sensitive APFS volume: allocation/release and reopened claim state, a pin race, same-claim Unicode aliases, distinct case-sensitive names, symlink and hardlink refusal, root substitution with both sentinels preserved, and unchanged settlement only after restoring the original scope. Subtree fingerprints change when an existing child changes; a bounded scan and a symlink-containing tree produce no complete endpoint. Seventy independent child hints are visited in persisted pages of 32, 32 and 6 without granting age/eligibility. A connected Unix peer is verified through inherited native socket credentials and a live Darwin incarnation. The ordinary read-only pressure and retained-handle boundary experiments also pass on APFSX.

This is supporting authority/observation evidence, not dedicated APFS admission or destructive qualification. The authority exercise uses a same-filesystem version-3 scope inside the disposable APFSX volume, with independent control state. No APFS versioned volume binding, broker mutation, interrupted actor recovery or release-runtime enablement is claimed. `ManagedTempRemoval.available`, drain and recovery remain disabled on Darwin. The approved T6 task remains open.

## T6 APFS broker handoff — incomplete, 2026-12-05

Source commits `290fdf5ef` and `4ff8753c7` add a native root broker prototype and its disposable fixture. Provisioning and handoff are compiled out of the release helper: only `INSRC_MANAGED_TEMP_APFS_FIXTURE=1` may start this service. Its scope response always reports destructive qualification false. No payload rename or unlink has been added. The daemon's Darwin removal, drain and recovery gates remain disabled, and no T6 task validation or production enablement is claimed.

[Run c2da1907-d85a-41c6-a3a1-45bc4b2b6f87](./evidence/t6-apfs-broker-2026-12-05/results.json) builds/typechecks the project and passes 62 cases across native APFS, removal, stability, sweep, ownership, pure APFS and MCP IPC suites, without failures or skips. The [additional forced-unmount run](./evidence/t6-apfs-broker-2026-12-05/forced-unmount-results.json) passes its single selected native broker case. [Source hashes](./evidence/t6-apfs-broker-2026-12-05/source-hashes.json), prepared contexts, TAP logs and disposal records retain exact evidence. The guest remains macOS 15.8.3 (24H241), x86-64, development Node 22.22.1; this does not qualify the disabled installed Darwin x64 runtime or the enabled Darwin arm64 target.

The root service accepts an initially unmounted, empty APFSX volume, a private writer mountpoint and independent control state. Root-owned durable configuration binds the volume UUID/root inode and the underlying writer/control volume UUIDs and inodes. A retained exclusive lock rejects competing brokers. Root-controlled socket parents and native peer credentials restrict the bounded request protocol to the expected daemon UID. Block and raw volume nodes must both be private to root. Metadata helpers observe the active mount inside the broker; they do not traverse an unrelated public directory while the volume is private. An existing but unavailable broker socket fails closed.

| Native exercise | Observed result |
| --- | --- |
| Writable file descriptor survives a freeze request | Normal unmount refuses; payload stays exact; durable seal remains pending and is reported sealed. |
| Broker stops with that descriptor retained | Restart refuses safely. After the descriptor closes, restart adopts the seal and mounts the same volume privately. |
| Broker stops after private handoff | Restart retains the private view and matching volume identity; the public writer path stays empty. |
| Public mountpoint or independent control directory is substituted | Scope observation refuses. Original and substitute objects remain intact; restoring the original restores observation. |
| Volume device permissions change or an unknown durable seal appears | Observation/startup refuses; the unknown record and payload are preserved. |
| Competing root broker, ordinary-user provisioning, or release-helper provisioning | Refused before admitting a new service. |
| Ordinary user invokes Disk Utility forced unmount | Refused both while the sealed broker runs and after it stops, before restart. |
| Writable shared mapping is changed to read-only protection | Normal unmount still refuses while the mapping retains its ability to regain write protection. |
| Matching fixture seal is thawed | Same original volume returns to the writer path; sentinel content remains exact. |

The fixture creates its APFSX volume with `diskutil apfs addVolume -nomount`. An earlier ordinary-mount fixture produced a foreign-owned `.fseventsd` entry and correctly failed the empty-volume check; the check was retained. Root configuration and lock records are moved into the disposable fixture only after its owned broker drains. [Native records and final disposal](./evidence/t6-apfs-broker-2026-12-05/native-records-and-disposal.json) show no fixture mounts or owned brokers remaining.

Remaining work is persistent daemon registry admission for APFS and its quota/container binding, production provisioning/deployment qualification, a contained bounded destructive actor with durable claim-specific progress/receipts, and interruption/drain/settlement/retirement through the original authority claim. The fixture seal is deliberately not a cleanup authorization. Its handoff/restart checks do not substitute for actor-interruption qualification. Existing direct-write/shared roots stay observation-only.

The two packaging defects mentioned in the earlier checkpoint are now fixed and their BUILD records explicitly human-approved: `56d12aaaf9957c6e` (fixture duplication, source `2202ec7cf`) and `0eb00c171c3ce21f` (production/shared asset staging, source `48e8b8b71`). Their evidence and completion records are retained in their respective standalone directories; tracker attachment was unavailable because the tracker is disabled.

## T6 APFS admission and registered actor — development fixture only, 2026-12-05

T6 remains open. Source `4643a7b3f` adds durable APFS ownership admission; `8e885e45b` implements the registered batch actor, receipt recovery and settlement-backed retirement; `eae96561d` exercises seven exact actor interruption points; `65bcb2ac9` routes ordinary small registered directories through that actor and retires settled seals during the same sweep pass. These are native development-VM results, not installed-runtime or release enablement. Release builds still cannot start the APFS broker, its scope protocol always reports destructive qualification false, and the default remover cannot mutate or recover on Darwin. Only an explicitly supplied fixture binary with `apfsFixture: true` admits the separately compiled actor. Unregistered APFS complete-proof mutation is explicitly blocked.

The [admission run](./evidence/t6-apfs-admission-2026-12-05/results.json) passes 65 cases. The [actor/interruption run](./evidence/t6-apfs-actor-2026-12-05/results.json) passes 71 cases, including nine native APFS cases and the existing removal, stability, sweep, ownership, pure APFS and IPC regressions. The later [ordinary-sweep run](./evidence/t6-apfs-ordinary-sweep-2026-12-05/results.json) passes its two selected cases after the small-entry routing and prompt retirement changes. Every run builds/typechecks once and records zero failed/skipped cases. Their directories retain source hashes, prepared contexts, child closure and TAP logs. The guest remains macOS 15.8.3 (24H241), x86-64, development Node 22.22.1.

The version-5 scope registry binds a positively brokered APFSX volume to its volume UUID, container UUID, positive quota and root identity. Existing shared or direct-write registries cannot be adopted. Admission checks an empty, unsealed scope and exact expected backing metadata under the existing authority guard. Every reopen verifies that metadata again. Native fixture cases reject changed volume/container/quota bindings without losing the claim, reopen the same claim while the volume is private, refuse allocation while a durable seal is pending or private, and distinguish dedicated APFS pressure from the shared payload parent. Scope discovery and target observations use broker metadata instead of the public underlying directory. A changed device number with a live claim refuses automatic rebind.

| Persistent relationship | Ownership and compatibility |
| --- | --- |
| Scope → one version-5 registry and one broker configuration | Daemon-owned registry records APFS volume/container/quota; root-owned configuration binds the underlying writer/control directories. Older readers reject unknown registry versions. |
| Scope → at most one active `APFSBATCH1` seal | Root-owned seal binds the scope volume, claim digest, registered target UUID and original inode/change time. Other claims cannot replace that seal. |
| Active claim → one journal (version 3) and at most one canonical progress record | Journal lives in the independent daemon control directory. Exact page intent and READY progress live in the independent root-owned broker store, with at most 128 postorder entries per page. Older journal readers refuse version 3. |
| Active claim → at most one external progress publication and one final receipt | External progress is immutable publication evidence, not the current recovery cursor. The receipt is exactly `REMOVED <journal digest>`. Neither record is overwritten on collision. |
| Settled claim → one version-2 retirement marker until consumption completes | Marker binds APFS metadata and exact recovery-file identities. Authority proves the claim absent under its guard before root progress is consumed, the seal is cleared and exact external records retire. Existing Linux journal/marker versions remain supported. |

The root process contains the actor; it does not launch a detached mutation child. It retains the scope lock, verifies its connected daemon UID, verifies the exact private journal digest and backing volume, and checks connection/topology/identity before each payload mutation. The actor stages a registered directory with exclusive rename, publishes exact intent before unlinking, syncs payload changes before acknowledging READY or publishing a receipt, and retains the seal across pages. Unknown intent is not replayed. A 321-file tree progresses in three pages, including a broker restart after the first page. The final receipt alone leaves the authority claim and writer seal intact. The real remover subsequently verifies the receipt, prepares retirement, durably settles that same claim and only then allows retirement to clear the seal. The native ordinary sweep also reclaims an expired small registered cache and reopens writers in the same pass, preserving unrelated payload.

Each interruption case provisions a fresh volume/authority and kills and drains its retained broker PID at an explicit fixture barrier. After restarting the broker, the real authority/remover checks these outcomes:

| Interruption point | Verified recovery outcome |
| --- | --- |
| Durable stage INTENT, before rename | Original files, claim and seal remain; ambiguous intent prevents automatic replay or settlement. |
| Quarantine rename synced, before READY | Quarantine and claim remain protected; no replay. |
| READY synced, before unlink intent | Recovery resumes the same claim, publishes a receipt, settles and retires it. |
| Unlink INTENT synced, before unlink | Exact remaining files and claim stay protected. |
| First unlink, before page acknowledgement | The three remaining files and quarantine metadata stay exact; claim and ambiguous intent remain. |
| Final payload sync, before receipt | Absence alone cannot settle the claim; intent and seal remain. |
| Receipt synced, before response delivery | Recovery verifies the receipt, settles the same claim and retires its records and seal. |

[Retained native records and disposal](./evidence/t6-apfs-actor-2026-12-05/native-records-and-disposal.json) include the independently retained configuration, canonical intent, registry and phase for each case, with no fixture mounts or owned brokers remaining after completion. Unknown records, substituted roots/control directories, foreign mounts, aliases and retained writers retain their earlier fail-closed checks.

Still required before T6 acceptance: complete-proof mutation and recovery for eligible unregistered APFS candidates; further settlement/retirement fault qualification on the native deployment; production broker provisioning and platform qualification before enabling capability. The available VM is Intel macOS, while installed-runtime policy still leaves `darwin-x64` unqualified and enables `darwin-arm64`. The deployment choice (qualify Intel runtime or use an arm64 Mac) is pending user clarification. No runtime policy, T6 task result or BUILD approval has been changed to imply those requirements passed.


## T6 APFS complete proofs and mountpoint guard — development fixture only, 2026-12-05

Source `21ac13b19` implements unregistered complete-proof removal and recovery, serializes new APFS claims per volume, and closes the underlying public mountpoint exposure. T6 remains open: release-helper provisioning, destructive qualification and default Darwin recovery remain disabled. The Intel installed-runtime prerequisite is tracked as `fdc04e1480935f0b/s1`; its LLD is pending human approval. It reuses the existing pinned Intel runtime and requires real clean native install/build evidence before promotion. No arm64 qualification is inferred from this Intel VM.

[Run 6c6a1628-c5a8-4504-b4f0-642a3ed78b06](./evidence/t6-apfs-complete-proof-2026-12-05/results.json) built/typechecked the source and passed **79 cases with zero failures, cancellations or skips**, including **17 native macOS cases**. The guest remains macOS 15.8.3 (24H241), x86-64, development Node 22.22.1. The serial native file has an explicit 1,200,000 ms coordinator budget; each case retains its 180-second host bound and 120-second guest guardian. [Prepared fingerprints](./evidence/t6-apfs-complete-proof-2026-12-05/prepared.json), [source hashes](./evidence/t6-apfs-complete-proof-2026-12-05/source-hashes.json), TAP logs and [confirmed actor closure](./evidence/t6-apfs-complete-proof-2026-12-05/cleanup.json) retain the exact tested inputs and outputs.

Before serving writers, the root broker guards the exact empty underlying mountpoint with root ownership, mode 000 and SF_IMMUTABLE; the guard remains while APFS is mounted publicly. Volume handoff uses non-forced unmount and verifies the held and named underlying identity. Native cases retain an ordinary user's directory FD from before provisioning and prove mkdirat, rename and flag-clearing refusal while the volume is private and across broker restart. Legitimate writes through the mounted volume still work. Root-only fixture teardown restores the original underlying metadata only after successful image detach and exact identity verification; production does not automatically clear this guard.

| Persistent relationship | Binding, ownership and compatibility |
| --- | --- |
| Scope → at most one active cleanup claim and root seal | Version 5 admission refuses a second claim even before sealing. Registered `APFSBATCH1` and complete-proof `APFSPROOF1` seals bind the original volume, claim/journal and target identity. The latter also binds the manifest digest and hex-encoded target path. |
| Unregistered claim → one version4 journal and complete manifest | Independent daemon control state binds the APFS volume/container/quota, proof fingerprint and manifest digest. Existing Linux version1 manifests and registered APFS version3 journals keep their existing formats. Unknown versions remain unreadable to older readers. |
| Complete proof → up to 4096 exact members, bounded by 8 MiB | Root actor verifies the full descriptor-relative member set before staging and again before mutation. No symlink, multiply-linked file, foreign mount, firmlink, unsupported type or unproved member is eligible. |
| Claim → canonical root-owned INTENT/READY progress and exact receipt | Durable intent precedes stage/unlink; unknown intent remains sealed. READY resumes only the same proof. Receipt publication follows final payload sync and verified target/quarantine absence. |
| Settled claim → version 2 retirement marker | The original authority commits settlement before the broker consumes progress/unseals; exact external recovery records retire afterward. A pre-stage stale proof can settle unchanged only after the authority verifies the original target identity. |

The native driver removes both an eligible single file and a nested 515-member Unicode tree, preserving their parent and siblings. Complete stability endpoints are separated by a controlled fixture clock of 24 hours, **not a real 24-hour elapsed qualification**. A deep child changed after proof capture survives; the unchanged target settles safely and its exact records retire. UTF-16/UTF-8 sort-order differences do not change exact manifest membership.

The full matrix repeats the seven registered interruption phases and adds all seven complete-proof phases: durable stage intent, rename before READY, READY, unlink intent, first unlink, final payload sync and durable receipt. Ambiguous intent retains the same authority claim, seal, remaining files and records; READY and receipt cases recover through the original verified volume before settlement/retirement. Four additional worker exits around retirement preparation, prepared marker, record unlink and control sync all recover after exact child exit; pending claims cannot retire early.

[Native records and disposal](./evidence/t6-apfs-complete-proof-2026-12-05/native-records-and-disposal.json) retain all 17 fixture records, original registries and guard-restoration checks. No fixture mounts or owned brokers remain. Fixtures now use sparse APFS images with unchanged logical capacity. A preliminary selected run exhausted VM free space while creating a dense image, before its protocol exercise; seven older retained images were converted to verified read-only compressed images, with each full logical device SHA256 matching the original raw image before removal. Their preservation records are included. A separate preliminary guard run exposed a directory-stream issue: reopening `.` traversed the public mount; the final code uses dup/fdopendir on the retained underlying FD and passed the full matrix.

Remaining before acceptance: qualify and promote the Intel installed runtime through its tracked prerequisite; implement and prove production root provisioning and deployment qualification without the fixture flag; run the two exact T6 planned acceptance mappings on that supported deployment. No T6 validation, runtime promotion or BUILD approval is implied by this development evidence.


### Intel installed-runtime prerequisite failed, 2026-12-06

The LLD for `fdc04e1480935f0b/s1` is now human-approved. Its clean native run
installed 675 packages and passed the full build under authenticated owned
Node 22.22.1/npm 10.9.4 with 30 correct lifecycle identities and confirmed actor
closure. The five-module smoke failed because LanceDB 0.40.0 has no Intel macOS
native package; the other four modules load. See the [failed qualification record](../../../plans/node-runtime-evidence/qualification-darwin-x64.md)
for exact logs and upstream package/maintainer evidence. Intel policy, APFS
production provisioning and T6 acceptance remain disabled/incomplete. Continuing
on Intel requires an additional reproducible native dependency packaging scope;
a supported arm64 macOS deployment remains an alternative.


### Existing Intel image build verified, 2026-12-06

The image does already contain a locally built LanceDB 0.40.0 x86_64 binding at
`/Users/subho/.insrc-intel-lance/native/lancedb.darwin-x64.node`; the initial clean
npm qualification did not select it. A follow-up under the authenticated owned
Node 22.22.1 loads all five native modules and passes disposable write, vector
search, close and persisted reopen checks. Both explicit native-path selection
and temporary normal package resolution pass, with the temporary package removed.
[Updated Intel qualification evidence](../../../plans/node-runtime-evidence/qualification-darwin-x64.md#existing-image-build-found-and-verified-2026-12-06)
records the exact binary/source hashes and retained recipe. No new LanceDB
compilation is needed on this VM. Fresh deployment selection/delivery, public
runtime promotion and APFS production qualification remain incomplete.

## T6 release deployment qualification — 2026-12-06

Source `6f1d11507` adds explicit root provisioning for the exact Darwin
24.6.0 / macOS 15.8.3 build 24H241 native x86_64 deployment, with Node 22.22.1. Its profile is
`macos-24H241-x86_64-apfs-v1`. Rosetta translation is excluded using
[Apple’s documented native-process check](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment#Determine-whether-your-app-is-running-as-a-translated-binary). This is not a general macOS capability or public
Intel source-runtime policy promotion. The available VM's separately built
LanceDB 0.40.0 binding and the authenticated owned Node distribution supply the
native runtime inputs already recorded above.

| Relationship | Ownership, cardinality and compatibility |
| --- | --- |
| Scope key → one protected image | Root creates a fresh sparse image as `/private/var/db/insrc-managed-temp-apfs/<uid>-<key>.sparseimage`, mode 0600, below the mode 0700 root directory. The record binds its inode. The live image catalog must name this exact file, owner 0, and the exact APFS source. All catalogued whole-disk, container, volume and raw-device nodes must be root-private. Physical disks and user-owned or relocated images are not admitted by this profile. |
| Scope key → one protected broker executable | Root retains the release helper as `<uid>-<key>.broker` in that directory, mode 0555, one link. Its SHA256 is part of the deployment record and is reverified before operations. Updating the helper requires a new recorded deployment; clients still use their normal unprivileged helper path. |
| Scope key → one deployment record | `<uid>-<key>.deployment` is a private, one-link root-owned `APFSDEPLOY1` record. It binds the exact profile, volume UUID, image inode and broker digest. Missing, changed or revoked records disable access without consuming claims or progress. Existing `APFSSCOPE1`, version 5 registries, journal versions 3/4 and version 2 retirement markers keep their formats. |
| Qualified root broker → one serial actor and one scope lock | The broker retains the existing native peer-UID, volume, private-mount, immutable writer-anchor and claim/progress checks. No mutation child is detached. Fixture freeze/thaw/pause commands remain unavailable in the release helper. Default Darwin drain and recovery require a qualified scope and the recorded Node version. |

Operator provisioning is explicit and precedes writers. Obtain the canonical
scope key/root and independent control directory from the daemon's existing
managed-temp authority. Stop allocation while provisioning; never adopt a
populated direct-write scope or rewrite a registry by hand. Create the new image
inside the already-private root store from the outset, using root with umask 077;
do not move in an image previously writable by the daemon user. Attach it as
root with ownership enabled, create a case-sensitive APFSX scope volume with a
positive quota using `diskutil apfs addVolume -nomount`, and leave it unmounted.
Restrict every image device and raw-device node before admitting writers. The
writer account's primary group must match the configured gid, and the account
must not belong to the operator group, which could retain raw-device access.

Install the exact built release helper under the protected per-scope name. Only
a root operator, after checking this profile's recorded native qualification,
publishes the canonical record below. Its inode is the image's inode; its digest
is the protected helper's SHA256. Publish without overwriting an existing
record, sync the record and root directory, and retain the qualification evidence.

```text
APFSDEPLOY1 macos-24H241-x86_64-apfs-v1 <lowercase-volume-uuid> <image-inode> <lowercase-helper-sha256>
```

Start that protected helper as root, retaining its process/service ownership:

```text
<uid>-<key>.broker serve-apfs <volume-device> <volume-uuid> <canonical-writer-root> <canonical-control-directory> <uid> <gid>
```

The root service verifies the exact image/source relationship before mounting.
It preserves configuration and seals on every ambiguous startup failure. The
daemon then calls the existing `ManagedTempOwnership.provisionDedicatedApfs`
API with the observed volume/container/quota binding under its authority guard.
The ordinary worker can use the default remover; no fixture option is supplied.
Reverify the UUID/device relationship when restarting after device renumbering;
never use a remembered BSD device path as authority or discard an unresolved
claim to force re-admission. Missing/mismatched mounts retain their fences.

For revocation, remove the root deployment record and drain the retained service.
Keep image, registries, seals, claims and control records available for recovery.
Do not clear the immutable writer anchor or remove backing storage while a
volume, actor or unresolved claim remains. The test fixture's teardown restores
its original underlying directory metadata only after its own server has drained,
its exact image has detached and the original inode/device have been verified.
That teardown is not a production unprovisioning API.


### Native results and correction record

The [full matrix](./evidence/t6-apfs-release-matrix-2026-12-06/results.json), run
`aa0f8ae8-29f0-4073-acf7-9a6a878b7fc7`, built/typechecked and ran 80 cases.
It recorded 78 passes and two failures: the default drain check incorrectly
reported readiness for a scope catalog with no dedicated APFS deployment, and
the release fixture's four retirement-fault scenarios exceeded their shared
30-second Python wrapper. The empty-catalog guard is restored. The retirement
wrapper is now 60 seconds; the release case has a 180-second guest guardian and
240-second host case bound. Existing phase fixtures retain their 120-second
native guardian and 180-second host bound. No mutation protocol or claim recovery
rule was relaxed to fix these failures.

The [final corrective run](./evidence/t6-apfs-release-qualified-2026-12-06/results.json),
`ed5a7572-2747-4dea-9d02-28ff44326cc8`, passes **65/65 cases**, with no
failures, cancellations or skips. Its explicit title selection includes all 62
host regressions and three native cases: full quota/container sampling, complete
proof receipt interruption/recovery, and the qualified release/default-remover
case. The full matrix's other native interruption cases passed. [Binary parity](./evidence/t6-apfs-release-qualified-2026-12-06/interruption-binary-parity.json)
confirms that all seven registered and seven complete-proof interruption phases
use the identical fixture actor SHA256 across both runs. The final default
release helper is separately exercised and fingerprinted; the added translation
check is absent from that fixture actor's compiled path.

The final release helper SHA256 is
`3d76678e005b914babd1d8fb9a377a053e6d74fce2f72dcc11be0c1a8739f9af`.
Its [root deployment record, registry and disposal evidence](./evidence/t6-apfs-release-qualified-2026-12-06/native-records-and-disposal.json)
bind the protected helper and image, the APFS volume/container UUIDs and
64,000,000-byte quota. Measured quota pressure is 96.6976%; sibling-container
pressure is 98.9807% while the scope has quota headroom. Removing the filler
restores normal. Retained writers force a safe busy refusal across service exit
and restart. A revoked record with a pending claim refuses allocation, default
drain and recovery without consuming the claim. Registered 321-file pagination,
broker restart, Unicode complete-proof cleanup, ordinary cleanup, and all four
settlement/retirement worker exits pass through the **default remover**, without
an APFS fixture override. Unregistered age observations still use a controlled
24-hour clock fixture; no real 24-hour wait is claimed.

Both evidence sets retain source/input/output hashes, TAP, exact child closure,
control records and fixture disposal. No owned broker or fixture mount remained.
Five detached pressure images were preserved byte-for-byte in protected host
storage after full SHA256 comparison and durable host publication. The
[full-matrix receipts](./evidence/t6-apfs-release-matrix-2026-12-06/image-preservation.json)
and [corrective-run receipts](./evidence/t6-apfs-release-qualified-2026-12-06/image-preservation.json)
retain their original identities, hashes and host paths; the latter also preserves
the cancelled run's pressure image. Guest control records remain in place. The first corrective selector also matched the parent
file and began unchanged native cases; its verified owning coordinator was
interrupted, host closure was confirmed, and the guest guardian drained before
the final explicit-title run. Its incomplete run is retained locally as
`cbe7a084-18e0-4a92-82af-21c02e3a8f9e` and supplies no acceptance claim.

This qualifies the explicitly root-provisioned backend on the recorded native
Intel VM/runtime. Public Intel installer policy remains disabled in the separate
runtime Story; no generic source-installer promotion, arm64 qualification,
Windows support or existing-user-data migration is implied.

### Tracked T6 validation

`insrc_build_step` validated `ed2fcb00f4ba0ee8/s1/t6` on commit
`c68d76a85`, recording `passed: true`, clean typecheck, all 12 mapped APFS
cases passing, and all three acceptance checks satisfied. The native qualification
is explicitly recorded as builder-reported evidence, not rerun by this gate.
The [full gate verdict](./evidence/t6-apfs-release-qualified-2026-12-06/build-validation.json),
[BUILD.md](./BUILD.md) and [TESTS.md](./TESTS.md) preserve that distinction.
T1–T5 remain validated; T7 remains pending, so the Story BUILD stays draft.
The original build range base remains `690ecf038b9ac81a8826e2327d29e5bfc6b4ba49`.
The qualification VM shut down normally after its fixture actors drained;
no active fixture mounts or brokers remained.
