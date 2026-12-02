# Native attempts after the T4 recovery correction

Source: `24f81149b95b4535b3bfe1d6fe735647c3b14d19`.
The input fingerprint `7cfa276886a4c05a616da1dbc3e00b26ebcab93d13522e39f7fe044f361d68b2`
matches the T4 host and focused Linux validation.

The first UTM macOS and OrbStack Linux ARM64 runs passed actual live runtime
acquisition, interrupted-publication recovery and same-inode zero-request
offline reuse. The real bootstrap publication fixture hit the 40-minute
slow-VM timeout on both platforms. Both cancellation cases passed. Native
application preparation and installed-consumer checks were not reached.
The original foreground commands each exited 1. The native coordinator
confirmed original actor closure and disposed each managed test home before
the two VMs were stopped normally.

The attempts overlapped each other and the host regression. Host swap usage
reached 18 GiB during the overlap. This is a recorded environment condition,
and the retry will remove the overlap. The initial attempts do not satisfy
the T10 native qualification checks.

[Run metadata](first-native-attempts.json) records exact platform, source, run
IDs, timestamps, disposition and archive hashes. Both archives retain the
original supervisor artifacts, runtime report, and coordinator journals and
TAP. The earlier native success remains tied to its original source commit.

## Serial OrbStack retry

Linux ARM64 run `b9bca7bc-cc76-49f3-bc55-e226c1ea492f` passed on
`24f81149b95b4535b3bfe1d6fe735647c3b14d19`, with UTM stopped and the host
regression closed. The native shell was `dash`. Its cancellation fixture
exercised SIGINT, SIGTERM and SIGHUP. Live acquisition, interrupted-publication
recovery, same-inode zero-request reuse, app-only source preparation, manager
inspection, and the isolated writable SDK all passed. The managed home was
disposed, all 46 original command identities reconcile, and the foreground
OrbStack shell exited 0. The VM was stopped normally.

[Linux audit](linux-serial-audit.json) pins the input and output fingerprints
and each member of [the raw archive](linux-serial-pass.tar.gz). The archive
retains the original supervisor, runtime report, TAP and source-worker closure,
receipt and inventory.

## Serial UTM retry

macOS ARM64 run `371f076c-2f73-4402-b976-1d36b78a7734` used the same
current source and input fingerprint, with OrbStack stopped and the host
regression closed. It passed live runtime acquisition, interrupted-publication
recovery and zero-request same-inode reuse. The real bootstrap publication case
`bootstrap uses real native publication exact helper exit and a fresh manager lock without host Node`
again reached the 2,400,000 ms fixture deadline. The cancellation case passed.
Native application preparation and installed-consumer validation were not
reached.

The original SSH foreground and guest supervisor exited 1. The coordinator
verified original actor closure, reconciled 16 command identities, and
disposed the managed home. UTM was stopped normally. See
[macOS audit](macos-serial-audit.json) and
[the raw archive](macos-serial-fail.tar.gz).

T9 passed on the corrected source and Linux qualified. T10 remains blocked by
the reproducible macOS bootstrap timeout. This attempt made no installer source
or qualification-policy changes.

The daemon registered the serial results in BUILD and TESTS revision 45.
The mapped Linux live check passed and the macOS live check failed. Typecheck
passed. [The registered verdict](registered-serial-result.json) identifies the
remaining macOS qualification gate. The temporary repo settings were restored.
