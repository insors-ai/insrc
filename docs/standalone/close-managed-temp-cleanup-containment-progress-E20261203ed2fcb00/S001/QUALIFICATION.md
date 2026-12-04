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
