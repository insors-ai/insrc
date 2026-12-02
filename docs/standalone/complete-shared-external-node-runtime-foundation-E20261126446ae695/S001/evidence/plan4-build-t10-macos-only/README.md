# T10 qualification after the slow-VM budget correction

The timing correction was approved as BUILD-4293ac813c837915-s1 revision 3.
Its source commit is `e49e298ffdf23dd9cf29394e69333310d869c159`.
Only the macOS native qualification was rerun after this approval.

## Fresh macOS ARM64 qualification

UTM native run `948b6f95-00f4-4a1b-8785-acb7a8e3b226` passed using Node
22.22.1 and npm 10.9.4 under the trusted slow-VM profile. Live acquisition,
protected publication, interrupted-publication recovery, same-inode
zero-request offline reuse, both real bootstrap cases, the application-only
native source build, installed-manager inspection and writable SDK all passed.
The bootstrap publication case took 34 minutes 24 seconds and cancellation
took 46 seconds. The application contained 55,099 files.

The original foreground SSH invocation and guest supervisor exited zero.
The native and build scopes and source worker reconciled 46 unique original
command identities. The managed qualification home was disposed. UTM was
stopped normally after the evidence export.

[macOS audit](macos-audit.json) pins both compiled source fingerprints and
every member of [the raw archive](macos-raw.tar.gz). The archive preserves the
original runtime report, TAP, process-closure journals, and app receipt and
inventory.

## Retained Linux ARM64 qualification

The prior isolated OrbStack run `b9bca7bc-cc76-49f3-bc55-e226c1ea492f`
remains a pass at its original execution source
`24f81149b95b4535b3bfe1d6fe735647c3b14d19`. Its 71 archive members were
rehashed and its 46 original command closures and managed-home disposal
remain recorded. Linux used real `dash` with SIGINT, SIGTERM and SIGHUP.
Its two bootstrap cases passed within the former 40-minute case ceiling and
the command passed within the former two-hour native command ceiling.
OrbStack remained stopped.

[Source comparison](source-scope.json) proves that the only implementation
delta was an increase to those two slow-profile ceilings, with two existing
test expectations updated. A snapshot comparison confirms identical normal
timing, runtime/manager settings and cleanup bounds. Installer verification,
publication, application preparation and consumer behavior use the same
implementation. [Linux carry-forward](linux-carry-forward.json) preserves
the original source, results, timestamps, tighter limits and archive digest.
See [the retained Linux evidence](../plan4-build-t10-recovery/README.md).

The previously registered T9 host regression recorded 345 passing cases in
67 files plus 22 controller checks at the prior source. The approved timing
fix added current-source evidence for 13 host policy, scope and containment
checks. The full host regression and Linux execution retain their original
source pins. The pre-existing local steering files are outside the build
inputs and the committed correction. T10 qualifies the runtime foundation and
installed-consumer boundaries. S4/S5 activation, release enablement and
Windows/x64 qualification remain separate.

The registered T10 validation passed and recorded BUILD and TESTS revision 46.
It accepted the fresh macOS run and the retained Linux proof. The mapped target
guard tests and typecheck passed. The temporary repo build commands were
[restored](settings-restored.json) after validation. The
[validation request](registered-request.json) and
[result](registered-result.json) preserve the registered checks and verdict.
