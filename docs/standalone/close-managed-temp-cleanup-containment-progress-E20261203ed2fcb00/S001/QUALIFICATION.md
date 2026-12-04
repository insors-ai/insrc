# T1 native mutation qualification

The Linux release actor's `remove-guarded` operation requires the exact full root of a separate mounted filesystem. It asks a root-credentialed local broker for a live grant bound to the root device and inode, mount ID, target, quarantine, and claim digest. It checks the connection before rename, each unlink, and receipt publication. The broker must keep the writer boundary enforced until the actor exits, including on connection loss. The native check does not create that boundary. The daemon's normal deployment path remains observe-only pending T2.

The qualification fixture used Docker 29.1.3 on Linux x86-64 7.0.0-44-generic with the `gcc:14-bookworm` image. The two containers had no network, all capabilities dropped, and no access to host payload paths. The actor container held a writable dedicated tmpfs mount and the writer container held a read-only mount of the same files. The broker socket and control evidence were private to the actor container. The native binary was compiled as a release actor without the legacy fixture macro. Test hooks paused or interrupted the binary without supplying its authorization.

- A denied broker grant preserved the payload and produced no receipt.
- The competing writer could read the same inode and could neither overwrite nor rename through its held directory handle.
- The release actor completed under the live grant and wrote the exact receipt.
- Interruption after the first unlink preserved the remaining file. Fresh guarded recovery refused the incomplete quarantine and left no receipt.
- Both containers and their temporary volume were removed.

Docker output is recorded at `/tmp/.insrc/guarded-release-GJ7FZE/results.log`. The repository test also covers a grant revoked before mutation. This fixture qualifies the native protocol and tmpfs containment test. Dedicated ext4 deployment and automatic daemon admission need their own qualification.
