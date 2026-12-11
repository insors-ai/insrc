# T14 — direct CLI, MCP and recovery entries

Public compiled CLI/MCP paths now await genuine S1 application admission before UI/logger/session imports. Native Linux/macOS retain the existing dynamic body, TTY requirement and MCP stderr logging. Actual native Windows execution remains refused. The same fixed owner/verifier handles private recovery with installer authority independently of a selected application or socket.

| Relationship | Direction and ownership | Compatibility |
| --- | --- | --- |
| Public CLI/MCP → application owner | One process retains one genuine qualification/production lease and closes it at natural completion. | Existing public paths, CLI TTY and MCP stdio remain. |
| Public recovery façade → recovery owner → lazy body | One awaited invocation owns one installer/recovery lease; close occurs on success or failure. No process-default application lease. | Existing source signer, source floors and preparation-only diagnostics remain. |
| Signed owner inventory → fixed recovery programs | Build API optionally measures both fixed source recovery programs with the factory, context, core and runtime inventory. A baked canonical independent root survives retaining the verifier elsewhere. | Private build composition only; no runtime caller-selected executable/key/owner root. |
| Installer → bootstrap toolchain | Only explicitly verified installation roots can consume their scoped owned toolchain. No directory-name admission or automatic candidate adoption. | Application routing/native smoke still require their own application role and exact candidate scope. |

Release/source lifecycle implementations moved behind thin façades. The three asynchronous release-bootstrap exports remain lazy, guarded exports. Recovery argument paths are checked against the enrolled namespace before metadata operations; healthy empty anchors require no selected payload or daemon. Selector inspection failures return the established structured `recovery-required` diagnostic with exit 4, retaining incumbent data. WSL admission failures remain outside that diagnostic conversion. Recovery neither selects nor starts a rebuilt candidate. Later lane integration must supply any additional independently verified scopes/application qualification; this task adds no S5 controller.

The existing fixed T9 observe/enroll/verify utility is unchanged. No shared Sc declarations, external protocol schemas or structured design companions changed. The table documents the private lease relationships; S2–S8 ownership boundaries remain unchanged.

## Verification

Owned Node22.22.1 coordinator run `80f6c3fc-5267-4aa6-8db2-a916ab134b0f` passed all **13 cases** with no skips: eight direct-entry cases, two source-predecessor cases and three signed-source qualification cases. Typecheck and `git diff --check` passed. The initial registered gate passed all eight mapped cases on `bad28f10b`. A final cleanup self-check changed the non-TTY CLI to retain exit code 1/message while returning normally through lease closure; both pipe and PTY exits prove close in the additional eight-case passing coordinator run `50aff654-b8b1-4956-843e-3fefdd215810`. This follow-up is submitted for registered revalidation. The stable preceding run also passed all six installed-entry cases, all six daemon-entry cases and the real compiled MCP SDK case; its failing recovery case is corrected and rerun in the final run. All run actors closed.

Direct execution/load hooks prove unprepared CLI/MCP/recovery/native probes refuse before actual effectful imports. The CLI uses real pipes and a real kernel PTY; UI service ports are modeled. MCP uses the real logger/session/SDK modules, initializes, pings and lists tools over stdio with no daemon/store. Signed recovery tests use a genuine installer envelope, an empty anchor, no selector/socket, retained standalone verifiers, tampered program bytes, wrong roles/state/root, and installer rejection at real application/native-smoke boundaries. Actual guarded native-smoke code reaches its first candidate-load sentinel only for the exact qualified scope.

Two original shared-checkout runs were invalidated by concurrent unrelated source edits. Work continues on isolated branch `work/wsl-s1` with separate dependencies/build outputs. Earlier failed runs are preserved. Source regression fixtures assume non-group-writable defaults: under host `umask 0002` their fixtures correctly fail existing ownership checks; the passing native regression run explicitly uses `umask 0022` without weakening those checks.

This is Linux-host boundary validation with modeled Windows observation ports, not Windows/WSL or macOS qualification. T15–T17, full product/provider/IDE workload and later delivery/activation evidence remain separate. BUILD human approval remains deferred until all 17 S1 tasks pass.

Evidence: [s1-t14-entry-2026-12-11.json](evidence/s1-t14-entry-2026-12-11.json).
