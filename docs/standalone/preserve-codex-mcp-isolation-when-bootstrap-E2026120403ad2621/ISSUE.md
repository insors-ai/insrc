<!-- insrc:artifact ISSUE-03ad2621402b6e23 -->

# Preserve Codex MCP isolation when bootstrap rejects disable overrides

## Reproduction

1. Use the Codex read-only session introduced by Story a9ae072ce3b7b794/S001, documented in docs/standalone/cliprovider-runreadonlysession-s-read-only-tool-E20261124a9ae072c/S001/LLD.md. The per-server disable logic was added in commit4760a99bd (2026-11-24 15:34IST) and wired into execution in abfb4c761 (15:48IST). [[c1]] [[c8]]
2. In an environment where codex mcp list --json reports built-in/plugin servers codex_app and enabled cua_repl alongside insrc, start a read-only judge session. In the live2026-12-04 check, both offending names report stdio transports and are absent from /home/subho/.codex/config.toml; codex_app is already disabled but still receives an override. [[c2]] [[c3]]
3. Observe Codex bootstrap reject the partial disable override with invalid transport in mcp_servers.codex_app; recovery removes that override and retries. The next bootstrap rejects cua_repl; recovery removes its override too. Daemon logs show both retries at12:26:16–17IST, after the judge start at12:26:15IST. The following judge attempt did start and inspect the repository. [[c4]] [[c5]]
Expected: the session either enforces its documented non-insrc MCP exclusion guarantee, or explicitly refuses when that guarantee cannot be established. Observed: startup recovers by dropping the rejected exclusion, with no demonstrated replacement exclusion for enabled cua_repl. This records loss of the guarantee, not proof an excluded tool was invoked. [[c3]] [[c5]]

## Root cause

codexReadOnlySessionArgs creates an enabled=false entry for every discovered non-insrc server, including already-disabled servers. Codex rejects partial overrides for the observed built-in/plugin registrations even though mcp list can describe their transports. readOnlySessionOnce then filters the named server out of attemptServers and rebuilds argv, so the retry omits that server's disable entry. The exact Codex-internal reason those registrations reject the override remains unverified; the provider's removal of the exclusion is directly visible. [[c3]] [[c5]]
The recovery was introduced by96ed7c3f8 (2026-11-24 19:38IST), extended to multiple rejected servers by16bbb6800 (20:41IST), and the combined TOML override plus warnings arrived in71de28e05 (21:42IST), all under Story a9ae072ce3b7b794/S001. [[c1]] [[c8]] Related ISSUE-08f9dd3412bc10f0 records the original bootstrap crash; this follow-up tracks the still-present retry/exclusion-contract gap after that recovery. [[c6]]
The overrides are arguments to a child invocation; this path does not modify the shared config file or establish disruption of other sessions. The two observed retries consumed about two seconds, and are not an established cause of the separate validation no-verdict/timeout problem. Analyzer caller coverage was incomplete and its test lookup broad; direct source reads, Git history and live logs supplement that limit. [[c2]] [[c3]] [[c4]] [[c7]]

## Fix intent

Restore an explicit, verifiable per-invocation MCP exclusion contract for Codex read-only sessions. Investigate a supported way to exclude built-in/plugin registrations; if an enabled server cannot be excluded under the requested policy, report that limitation and refuse rather than silently claim isolation after dropping its override. Avoid unnecessary overrides of already-disabled registrations where compatible with the effective policy. Preserve other sessions and shared configuration. Add regression and isolated live evidence for normal servers, already-disabled and incompatible built-in/plugin servers, multiple failures, effective tool exposure, bounded recovery and diagnostics. Do not infer a native built-in tool allowlist from MCP restrictions. Reference the originating Story and existing bootstrap issue throughout subsequent design. This request is to log the defect only: no code, design or build is authorized by this record. [[c1]] [[c3]] [[c5]] [[c6]]

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/cliprovider-runreadonlysession-s-read-only-tool-E20261124a9ae072c/S001/LLD.md` — "Originating Story a9ae072ce3b7b794/S001: CliProvider read-only tool restriction design."
- **[[c2]]** `step-output` `Live read-only Codex/config inspection,2026-12-04` — "codex mcp list --json exits0: codex_app enabled=false, cua_repl enabled=true; both transport.type=stdio. Neither is present in the inspected user config; no config content or secrets recorded."
- **[[c3]]** `code` `src/agent/providers/cli-provider.ts:327-339` — "For each server other than insrc, add a table entry with enabled=false, then pass the combined table through -c to codex exec."
- **[[c4]]** `step-output` `/tmp/.insrc/daemon.19.log:46360-46364` — "Judge start1796367375170; rejected codex_app override1796367376532 with298639ms remaining; rejected cua_repl override1796367377073 with298098ms remaining."
- **[[c5]]** `code` `src/agent/providers/cli-provider.ts:949-977` — "Recovery filters the rejected server out of attemptServers, deducts elapsed budget and retries with that override absent."
- **[[c6]]** `prior-artifact` `docs/standalone/codexreadonlysessionargs-blanket-per-server-disable-override-E2026112408f9dd34/ISSUE.md` — "Related ISSUE-08f9dd3412bc10f0 documents the original partial-override bootstrap failures for codex_app and cua_repl."
- **[[c7]]** `analyze-bundle` `insrc_analyze_step file-scoped provider grounding,2026-12-04` — "Provider file:70 indexed entities,35 exports;10 inferred caller records with incomplete graph coverage. Broad432-candidate test lookup is not complete relevant test evidence."
- **[[c8]]** `step-output` `Git show/log/blame inspection for src/agent/providers/cli-provider.ts,2026-12-04` — "4760a99bd:2026-11-24T15:34:33+05:30 disable construction; abfb4c761:15:48:31 live discovery wiring;96ed7c3f8:19:38:27 single retry;16bbb6800:20:41:52 multiple-server recovery;71de28e05:21:42:51 combin"
