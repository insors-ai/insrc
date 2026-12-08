# S1 T10 validated checkpoint — 2026-12-08

T1–T10 are registered-passed on branch v2 for Epic b96c401021db48d8.
The cumulative S1 BUILD must remain open until all 17 tasks finish, per user
instruction. No automated review endpoints or human artifact approvals were
used for these task checkpoints. T11–T17 remain.

T9 source/validation commits are b30e542d4 and 57240647d; both were pushed.
T10 preparation source is pinned by actual fresh WSL build commit d3bbccffb,
and its retained evidence/source-check case was committed as def8b964a. Its
registered gate passed all acceptance checks, typechecking and eleven mapped
cases. See the Epic's S001/T10-IMPLEMENTATION.md and evidence/s1-t10-* records.
The exact 853,310-byte candidate record has SHA-256
03f671ba26f12ed240243fb8df8a6eefa2a0dfae733b31daa4d42bc903bfb389.
It records 682 package locations, 185 native/build artifacts and 27 tools,
with no required unavailable input. All proof is development/qualification:false.

The final private Linux work is
/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/54e4cb60-0a88-4136-b7ca-7af5ab95e1ef/fixture/native-2906bbf7-81e6-402c-ad1f-69d4b2e13d1f.
Its candidate checkout, runtime, logs and complete inventory are retained.
Build controller 03695245-a5ba-4533-a3f6-f688bc51f5f8 and inner build
e3ed5ee0-83e0-4717-8fc1-02f7d7a42610 confirmed cleanup. The outer build-role
subreaper retained a direct pidfd, reaped one naturally exited helper (exit 0),
and required actual ECHILD. Failed/live descendants refuse and cleanup signals
only kernel-confirmed owned child pidfds. T9's strict bootstrap monitor was
not changed or overridden. Earlier failed preparation/overlay runs are retained
as separate evidence and must not be relabeled as passing qualification.

Controller helpers are ignored under .insrc/tmp/t10-wsl; T9 package/VM helpers
remain under .insrc/tmp/t9-wsl. Base source bundle pins commit 57240647d;
refresh.py updates the incremental bundle metadata, SHA-pinned driver and fixed
build.ps1 from the current HEAD. dispatch.py is in t9-wsl; normal dispatch must
not interrupt active foreground jobs. Labels prefixed during- use a separate
console safely. result.py requires matching job IDs. Never print fixture-server
tokens or test-issuer private keys. Do not mutate source/tests during a checkout
coordinator run. No current host test run or guest build remains active.

The user has not yet answered an asynchronous question about installing
GNOME Keyring for T11's isolated credential case. No host/guest OS package
installation or elevation has been done. Actual guest checks show D-Bus and
libsecret available, no Secret Service activation file/provider, and no
libgck-1-0/libgcr-base-3-1. Recheck whether a wholly private authenticated fixture
dependency can meet T11 without OS installation before treating this as blocked;
any OS installation still requires the user's explicit answer. Current cached
Ubuntu metadata knows gnome-keyring 46.1-2ubuntu0.2; do not treat that alone as a
new qualification or execute unverified downloaded binaries.

T11 was subsequently admitted with the registered build tool. Fresh structured
analysis completed using four deterministic profiles/import lookups; the graph
reported incomplete caller coverage, so actual sources and grep callers were
also read. No T11 runner has been implemented or validated yet. Existing
sourceRuntimeSmoke loads only five modules, without operations. Reuse candidate
resolution and the genuine S1 admission verifier; do not mistake its bootstrap
qualification marker for a new native harness. A new suite must have the exact
matching private qualification anchor/harness/grant before native effects.

The pending OS package request is now concrete: in Ubuntu-24.04 only,
`sudo apt-get install --no-install-recommends gnome-keyring`. Read-only apt
simulation succeeded: 15 new packages, zero upgrades/removals. It includes
libgck/libgcr, GCR/GTK support, p11-kit and pinentry. No command was elevated and
no package was installed. See the tracked s1-t11-secret-service-prerequisite
record. The user has not answered the asynchronous request. A subsequent yes
covers that OS package action only, never the cumulative S1 BUILD.

After consent, finish the prerequisite and continue admitted T11; preserve all
whole-Story approval discipline and exact candidate/closure scope. If choosing a
private authenticated fixture dependency instead, explain the changed approach;
never treat elapsed time as permission for an OS install.

T10 reused existing Linux ELF/runtime and build helpers; its broad analyzer call returned a tool error, so direct reads
were used and the limitation was reported. T11 should use fresh structured
analysis. Preserve the source/managed/native-platform gates and the recovered
VM session; no WSL termination/default/policy changes or live image repair.
