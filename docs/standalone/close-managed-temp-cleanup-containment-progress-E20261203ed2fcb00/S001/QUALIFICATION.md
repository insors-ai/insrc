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

The sweep samples each admitted ext4 filesystem independently of the shared temp parent. The isolated binding test uses separate real ext4 disks for admission and substitution, reopens the authority across process restart and remount, and verifies durable claims and pins. Ext4 admission permits observation and ownership operations. Destructive admission additionally requires a deployed broker that can enforce writer exclusion across all mount namespaces, including other namespaces invisible to the local filesystem probe.
