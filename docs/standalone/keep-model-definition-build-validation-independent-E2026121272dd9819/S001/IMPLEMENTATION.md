# Model-definition build check correction

Approved ISSUE-72dd981922705b78 was implemented through its registered build
admission. The source change is four lines in scripts/check-model-definitions.mjs:
reuse the existing path-free probe-worker logging mode before the dynamic catalog
import, overriding inherited modes. The same validator, shipped-catalog selection
and invalid-entry refusal still execute. src/shared/paths.ts and
src/shared/logger.ts are unchanged. No schema, storage, IPC, runtime authority or
new component relationship changed, so existing design artifacts remain adequate.
No new dependency or configurable bypass was added.

The existing regression file now checks default, CLI, daemon, MCP and probe-worker
inherited modes with valid and structurally invalid catalogs, WSL hints requiring
application admission on Linux, and an empty private HOME. Validation succeeds or
reports the invalid entry without creating application state. The pre-existing
shipped-catalog redirection and build-stage ordering checks also pass.

Local Node22.22.1 repository coordinator passed 2/2 tests, no skips/failures,
confirmed actor cleanup, after the complete source build. Separate
`npx tsc --noEmit` exited zero. Actual macOS on exact source commit
0a0b953bbca397a9108ae550663ac56d9c3eca1e passed the same 2/2 tests, no skips/failures,
with a complete coordinator build and confirmed closure. It reused the private
T15 dependency installation; it is compatibility evidence, not fresh dependency
qualification. Full results, TAP, build logs, closure journals and retention hashes
are under the parent Epic's S001/evidence/s1-t17-model-check-fix-2026-12-12.

Self-check: the fix changes only the build-check process's logging context;
structural validation still fails on malformed catalog data. It does not relax
WSL admission or assign any application path owner. Linux hints reproduce the
pre-admission boundary. macOS executes the same build/check script. The previous
native WSL failed build remains historical evidence, not a pass.

The new clean WSL build was dispatched, but neither it nor the progress query has
returned a receipt. The VM now displays its lock screen; user sign-in was requested.
Do not claim it started/completed, rerun blindly, reset the VM or weaken its lock
policy. Inspect progress after sign-in before dispatching a build. Exact intended
source is 0a0b953bbca397a9108ae550663ac56d9c3eca1e; full base and delta source
bundles are SHA pinned. Registered bugfix validation/BUILD approval and T17 native
qualification remain pending. No partial S1 BUILD approval, S8 receipt or production
activation is claimed.
