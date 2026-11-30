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
