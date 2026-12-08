# S1 T10 — candidate native inventory

**Current disposition:** fresh Windows/WSL development preparation and eleven
focused source tests pass; registered T10 validation passed all acceptance checks,
typechecking and eleven mapped cases.

This task adds a developer preparation producer and a read-only inventory. It
does not issue grants, run application/native proving cases, install host packages,
change installed launch paths or enable WSL production support. T11 owns native
operations; T16/T17 retain actual final-candidate qualification.

`scripts/prepare-wsl-native-candidate.mjs` requires an actual non-root WSL Linux
session, the exact clean source commit containing the producer, an already
reserved private qualification workspace, ext4 roots and the pinned official
Node 22.22.1 archive. It creates a new fixture workspace and retains it on both
success and uncertainty. There is no recursive user-state cleanup or recovery
guess. It uses the existing offline runtime provisioner; the controller's actual
Node bytes must match that verified extraction. npm and native headers come from
the same owned distribution. The copied source `.npmrc` must retain its exact
Node header pin.

Preparation clones a fresh checkout without hardlinks, checks out the exact
commit, runs the owned npm `ci --no-audit --no-fund`, then invokes the existing
owned build coordinator and all its required build stages. HOME, npm cache and
configuration are private; global/user npm configuration, Git hooks/global
configuration and live providers are disabled for this explicit build. Required
tool presence is recorded before install/build. No package-manager elevation or
host package installation is performed. The retained records include command
logs and their hashes, coordinator IDs, drift checks, actual closure, build
policy, pinned header-tree digest and the inventory. This is an explicit build
tool, with no route from the installed application or fixed environment gateway.

`scripts/wsl-native-inventory.mjs` reuses the existing Linux ELF inspector and
owned runtime inventory. It reads the actual lock v3 package locations and uses
the candidate's Node resolver search paths for dependency edges, including
transitive and workspace packages. Required missing packages, unlocked targets
and escapes refuse. Missing optional platform packages remain explicit data.
The collector never imports candidate package entrypoints.

| Relationship | Direction and cardinality | Meaning |
| --- | --- | --- |
| Candidate → package | One candidate contains many lock locations | Each location retains actual manifest/version/integrity and workspace identity. |
| Package → resolved package | Each dependency name resolves to zero or one candidate location | Zero is allowed only for an explicitly optional dependency; required absence refuses. Many parents can resolve to the same package. |
| Native file → package/helper | Each measured native file has one closest package owner or explicit shipped-helper role | This is inventory attribution, not a process or installation ownership grant. |
| ELF → linked library | One binary names many libraries | Resolve only candidate/system library paths, retain exact file digests, and report unavailable dependencies. Never use `ldd` to execute candidate code. |
| Evidence → measured candidate | A retained record names one exact preparation | Changing a package edge, file, mode, link, helper or binary invalidates comparison; evidence is outside its own measured subject. |

The collector enumerates the full actual candidate tree, detects native names
and ELF magic rather than a five-module allowlist, and retains every discovered
binary. ELF class, machine, dependencies, search paths and compatible Linux ABI
checks are recorded. Foreign/non-runtime artifacts remain attributed data;
unrecognized candidate-native bytes are unavailable. Candidate directories are
checked against the actual ext4 device and mount ID throughout measurement;
outside/broken links, external hardlinks, group-writable content, substitution
and concurrent changes refuse. Source/build/dependency/helper/protocol/schema/
client/compiler/native/tool/Node/npm digests and exact build inputs remain
separate. Volatile candidate prefixes in library observations are normalized
only for the native subject digest; raw observations are retained separately.

CLI and Ollama inventory records executable presence and bytes only. It invokes
no provider commands and reads no credentials. Missing build prerequisites and
runtime context are explicit unavailable results, never qualification success.

The ten focused tests cover candidate/transitive resolver closure, omitted or
changed binaries, unknown native bytes, wrong mounts, missing/unlocked packages,
escaping links, non-execution of provider tools, pre-effect preparation refusal,
and an actual ELF/system-library measurement. Synthetic foreign artifacts prove
the collector's accounting only. The actual ELF test does not load the copied
program. Run `e01acc0b-ab8d-43af-a87c-756d1c967c30` rebuilt/typechecked with owned
Node 22.22.1 and passed all ten tests with confirmed cleanup and no skips.

Actual fresh Windows/WSL preparation and registered T10 validation are the next
checks. These source tests alone are not native application qualification.

The first actual Windows/WSL preparation refused before npm installation because
npm rejects loading `/dev/null` as both user and global configuration. The
retained coordinator confirmed cleanup. Preparation now writes two distinct
exclusive private empty config files; an actual owned npm `--version` case
proves acceptance without inherited settings. Relocatable ELF compiler outputs
are retained and attributed as build inputs rather than runtime load targets;
an actual compiler fixture checks that distinction. See the retained
[initial refusal](../evidence/s1-t10-initial-preparation-refusal-2026-12-08.json).
The corrected actual fresh preparation and registered gate remain pending.

The next actual fresh WSL npm ci and complete owned build passed, then package
inventory exposed a built-in-name collision (`readable-stream` → npm package
`string_decoder`). Dependency location lookup now uses Node's package subpath
search list rather than built-in import resolution. Actual node-gyp internal
hardlinks are retained with exact topology; missing/external links refuse and
all candidate metadata is rechecked after measurement. Foreign-platform binary
suffixes are attributed explicitly; unsupported candidate bytes still refuse.
Readelf diagnostics are bounded, hashed and retained without flooding the owner
stream. The owned Node ELF and its system dependencies, GCC internal compiler
executables and binutils/package build tools are also inventoried. None of this
loads candidate code or executes provider CLIs.

Read-only development probes against the completed candidate measured 682
package locations and 185 native/build artifacts with no unavailable entries.
Those collector overlays are explicitly distinct from final committed-source
proof; see [resolver/topology development evidence](../evidence/s1-t10-resolver-topology-development-2026-12-08.json).
The final committed-source preparation is rerun before registered validation.

The subsequent fresh Node preparation completed but its bootstrap-only outer
monitor refused an adopted descendant. That refusal is retained as
[non-passing evidence](../evidence/s1-t10-bootstrap-monitor-refusal-2026-12-08.json).
The developer fixture now uses a separate build-role owner for the complete
build process tree. It retains a direct pidfd, becomes the actual subreaper,
records/reaps naturally exited adopted children, requires all zero exits and
actual ECHILD, and refuses live descendants after the closure ceiling. Forced
cleanup never becomes passing evidence. Cleanup signals only kernel-confirmed
owned child pidfds, and diagnostics/streams remain bounded. A real kernel test
covers a naturally exited helper, a nonzero helper and a surviving helper, then
requires ECHILD. T9's authenticated fixed-bootstrap monitor is unchanged.

Final fresh development preparation passed against exact commit
`d3bbccffb5ee80e49eb02fc00de2de2537f5e98c` in job
`23b3c8d2-b890-4933-aa5b-037567a59a15`. It ran authenticated owned npm ci and
all required daemon build stages, measured 682 package locations and 185
native/build artifacts, recorded 27 build/provider tools, and reported no
unavailable required input. The outer owner recorded one naturally exited
adopted helper with exit code zero and proved ECHILD; both build coordinators
also confirmed closure. No bootstrap-only closure refusal was overridden.

The exact 853,310-byte inventory has SHA-256
`03f671ba26f12ed240243fb8df8a6eefa2a0dfae733b31daa4d42bc903bfb389`.
[Development result](../evidence/s1-t10-native-candidate-development-2026-12-08.json)
and [complete inventory](../evidence/s1-t10-native-candidate-inventory-2026-12-08.json)
retain source hashes, runtime/headers, package edges, native topology/ELF/system
libraries, toolchain and build records. Export bytes were independently hashed.

Focused run `821d5dc1-def6-42b6-a8bb-1551730e738e` rebuilt/typechecked and passed
all eleven cases, with zero skips/failures and confirmed cleanup. The added
recorded-evidence check validates current preparation-code hashes and the exact
recorded candidate, not a relabeling of that candidate as a later source build.
All records remain `qualification:false`; T11 actual native operations and T17
final-candidate qualification remain required.

[Registered T10 validation](../evidence/s1-t10-registered-gate-2026-12-08.json)
passed. The cumulative S1 BUILD stays open until T11–T17 also complete and the
user approves the whole Story. No partial BUILD approval was requested.
