# T1 native mutation qualification

The experimental Linux `remove-guarded` operation requires the full root of a separate mounted filesystem. It asks a root-credentialed local broker for a live grant bound to the root device and inode, mount ID, target, quarantine, and claim digest. It checks the connection before rename, each unlink, and receipt publication. A broker grant alone does not prove writer exclusion outside this test topology. The experimental operation is available only in the guarded fixture build. The release actor refuses it.

The test of the guarded-path prototype used Docker 29.1.3 on Linux x86-64 7.0.0-44-generic with the `gcc:14-bookworm` image. The two containers had no network, all capabilities dropped, and no access to host payload paths. The actor container held a writable dedicated tmpfs mount and the writer container held a read-only mount of the same files. The broker socket and control evidence were private to the actor container. That run compiled the source at `d6b5b0ee5` without the legacy fixture macro. Test hooks paused or interrupted the binary without supplying its authorization.

- A denied broker grant preserved the payload and produced no receipt.
- The competing writer could read the same inode and could neither overwrite nor rename through its held directory handle.
- The release actor completed under the live grant and wrote the exact receipt.
- Interruption after the first unlink preserved the remaining file. Fresh guarded recovery refused the incomplete quarantine and left no receipt.
- Both containers and their temporary volume were removed.

Docker output is recorded at `/tmp/.insrc/guarded-release-GJ7FZE/results.log`. The repository test also covers a grant revoked before mutation. T1 remains incomplete. A deployed broker must establish and hold mandatory writer exclusion through actor exit, including on connection loss. T2 will separately qualify the dedicated ext4 deployment.

## Ext4 writer-mount handoff

The native `seal-writer` operation verifies that the actor mount and writer mount have distinct mount IDs and expose the same root inode of a dedicated filesystem. It applies `MOUNT_ATTR_RDONLY` to the writer mount and verifies that the original mount paths still resolve to the held mounts. The actor mount stays writable. The operation does not grant removal.

A disposable QEMU guest booted Ubuntu Linux 7.0.0-44-generic and mounted a fresh 32 MiB ext4 image. The release helper rejected swapped mount identities and returned busy with a writable file descriptor open on the writer mount. After that descriptor closed, the helper sealed the writer mount. A held directory descriptor still allowed reads, while overwrite and rename failed. The actor could unlink through its writable mount. The guest and its disk image were removed after the run. The [native handoff log](/tmp/.insrc/native-broker-vm-mSyHWF/native-handoff.log) and source digest remain in the test evidence directory.

The handoff covers a specific writer mount. A deployment broker must own provisioning and every writable exposure from creation so there is no alternate writable alias. Existing direct-write scopes remain observation-only.
