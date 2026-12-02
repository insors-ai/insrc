<!-- insrc:artifact ISSUE-9583f52fe5a2248f -->

# Fix vibe --enabled-tools flag values AND add --auto-approve so read-only sessions actually get the two analyze tools

## Reproduction

Live probes against the installed vibe 3.1.5 binary (/tmp/vibe-p1, /tmp/vibe-p2, and this amendment's own probes):
1. `vibe -p --output json --enabled-tools connector_insrc_insrc_analyze --enabled-tools connector_insrc_insrc_analyze_step` (today's buildArgv output) -> zero tool groups mounted; the mcp_insrc connector never appears.
2. `vibe -p --output json --enabled-tools insrc_insrc_analyze --enabled-tools insrc_insrc_analyze_step` (the display-name form, no approval flag) -> the mcp_insrc connector mounts with exactly the two analyze tools, but calling insrc_analyze is denied: "Tool call denied: mcp_insrc.insrc_analyze (needs approval, which a headless run cannot give)" -- the default headless approval policy denies every tool call, allowed or not, when no approval flag is passed.
3. Adding --auto-approve (the same flag buildApprovalArgs already emits for VibeApproval 'auto') on top of the corrected --enabled-tools values: insrc_analyze succeeds with a real result; file_system.bash stays denied ("Tool call denied: file_system.bash (Tool execution denied by approval policy)"); insrc_schema (not in the enabled list) errors as not-registered (TypeError: not a function), never even reaching the approval layer. So the three allowed/disallowed cases all land correctly once both changes are in place.

## Root cause

Two independent bugs in buildArgv's read-only branch (src/shared/vibe-adapter.ts:910-928):
(a) Line 918 pushes `connector_insrc_${toolId}` as the --enabled-tools value, but vibe 3.1.5 matches --enabled-tools against the MCP tool's own display name `{server}_{tool}` (the server is registered as `insrc` in ~/.vibe/config.toml, so the real names are `insrc_insrc_analyze` / `insrc_insrc_analyze_step`); `connector_` is reserved for plugin connectors (e.g. connector_web_search_*), not MCP servers. Nothing matches, so --enabled-tools's own "disables all others" behavior filters out every tool including the two intended ones, and the mcp_insrc connector never even mounts.
(b) The same branch (comment at line 914-917) intentionally passes no approval flag at all. Vibe's default headless approval policy is 'ask', which denies every tool call with no human present to approve it -- so even once (a) is fixed and the two analyze tools are visible, calling either of them is denied rather than executed. buildApprovalArgs (lines 901-908) already has the needed mapping for VibeApproval 'auto' -> ['--auto-approve'] (line 904), used by other call sites, but the read-only branch never reaches it.

## Fix intent

In buildArgv's read-only branch: (1) change the --enabled-tools value pushed at line 918 from `connector_insrc_${toolId}` to the MCP display-name form `insrc_${toolId}` (and add that display-name form to candidateNameForms so the structural catalog/denial checks recognize it too); (2) also push buildApprovalArgs('auto') (i.e. ['--auto-approve']) in this branch, so the two now-correctly-named tools can actually complete instead of being denied by the default headless policy. --enabled-tools's own allowlist already disables every other tool (bash, file writes, other insrc tools) independent of the approval flag, so adding --auto-approve does not widen the read-only guarantee -- live-verified above. Align runQualificationSuite's required-catalog echo to the corrected names, and update the three vibe-adapter-readonly-* tests (argv assertions, qualification-suite fixtures, and the cache-key fingerprint) accordingly.

## Citations

- **[[c1]]** `code` `src/shared/vibe-adapter.ts:910-928`
- **[[c2]]** `code` `src/shared/vibe-adapter.ts:901-908`
- **[[c3]]** `code` `src/shared/vibe-adapter.ts:918`
- **[[c4]]** `code` `src/shared/vibe-adapter.ts:904`
- **[[c5]]** `step-output` `live probe: vibe -p --output json --enabled-tools connector_insrc_insrc_analyze --enabled-tools connector_insrc_insrc_analyze_step -> zero tool groups mounted (session /tmp/vibe-verify-1, /tmp/vibe-p1)`
- **[[c6]]** `step-output` `live probe: vibe -p --output json --enabled-tools insrc_insrc_analyze --enabled-tools insrc_insrc_analyze_step (no approval flag) -> mcp_insrc mounts with the two tools, but insrc_analyze call is denied: "Tool call denied: mcp_insrc.insrc_analyze (needs approval, which a headless run cannot give)" (session /tmp/vibe-verify-3)`
- **[[c7]]** `step-output` `live probe: same --enabled-tools plus --auto-approve -> insrc_analyze succeeds with a real analyze bundle; file_system.bash stays denied; insrc_schema errors as not-registered (sessions /tmp/vibe-verify-9, /tmp/vibe-verify-10)`
- **[[c8]]** `prior-artifact` `ISSUE-b7d778dc430e0c03 (prior revision, naming fix only)`
