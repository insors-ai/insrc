# Linux native removal qualification

The removal actor reports its protocol, operating system, architecture, kernel release and verified backing filesystem from a non-destructive probe of the held scope root. The controller requires an exact qualified combination before it issues a new claim or recovers an existing claim.

| Protocol | Operating system | Architecture | Kernel release | Filesystem | Result |
| --- | --- | --- | --- | --- | --- |
| v1 | Linux | x86_64 | 7.0.0-44-generic | ext4 | 7 passed |
| v1 | Linux | x86_64 | 7.0.0-44-generic | tmpfs | 7 passed |

Both runs built the native actor from source with warnings treated as errors and executed the cases in `src/daemon/__tests__/managed-temp-removal.test.ts` using Node 22.22.1. The ext4 run used an empty workspace fixture directory as `TMPDIR`. The tmpfs run used the OS temporary directory. Verify each location with `findmnt --noheadings --output FSTYPE --target <fixture>`. Set `TSX_DISABLE_CACHE=1` when using a disposable fixture directory.

The mount case created a read-only bind mount with the same device ID and a distinct kernel mount ID. The native actor accepted the control tree and rejected the mounted subtree. The interruption case stopped the native process after its first successful unlink, then verified that recovery preserved the partial quarantine and its authority claim. The suite also exercised completed recovery, descendant changes, retired claims, concurrent pinning, unsupported qualification and byte-for-byte receipt verification.
