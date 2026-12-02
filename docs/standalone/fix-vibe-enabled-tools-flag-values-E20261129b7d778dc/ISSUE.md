<!-- insrc:artifact ISSUE-b7d778dc430e0c03 -->

# Fix vibe --enabled-tools flag values to the MCP display names (insrc_<tool>) so read-only sessions get the two analyze tools

## Reproduction

vibe -p --output json --enabled-tools connector_insrc_insrc_analyze --enabled-tools connector_insrc_insrc_analyze_step yields a session with ZERO tool groups; with insrc_insrc_analyze / insrc_insrc_analyze_step the mcp_insrc group carries exactly the two analyze tools (live probes /tmp/vibe-p1, /tmp/vibe-p2, vibe 3.1.5).

## Root cause

buildArgv passes connector_insrc_<toolId> as the --enabled-tools values, but vibe 3.1.5 matches the allowlist against the MCP tool display name {server}_{tool} (insrc_insrc_analyze); connector_ is only for plugin connectors. Nothing matches, so every tool is filtered out.

## Fix intent

Pass insrc_<toolId> as the --enabled-tools values in buildArgv; add the display-name form to candidateNameForms; align runQualificationSuite required catalog echo; update the three vibe-adapter-readonly-* tests.

## Citations

- **[[c1]]** `code` `src/shared/vibe-adapter.ts#buildArgv`
- **[[c2]]** `code` `src/shared/vibe-adapter.ts#candidateNameForms`
- **[[c3]]** `code` `src/shared/vibe-adapter.ts#runQualificationSuite`
