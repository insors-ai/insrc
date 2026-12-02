<!-- insrc:artifact ISSUE-8938bbe78df5abc6 -->

# Expose the verified selected-release MCP entry in installer discovery

## Reproduction

Run read-only installer discovery for a managed macOS or Linux bundle or dev installation whose selected release contains the MCP executable. The selected result lists the private Node and manager paths. The VS Code startup task also needs the verified MCP entry to rebind the MCP client to that installation.

## Root cause

Installed control verification checks the packaged MCP file when it belongs to the selected release inventory. The discovery result carries the selected release ID, private Node, manager entry and daemon endpoint. It omits the MCP file and its verified inventory membership.

## Fix intent

Project the verified MCP entry for the selected bundle or dev release through read-only discovery. Leave the capability absent when the owner cannot prove a file belongs to the selected release. Preserve the installed manager protocol for existing releases and validate both delivery modes, missing membership and changed bytes.

## Citations

- **[[c1]]** `code` `src/installer/discovery-entry.ts:83-119`
- **[[c2]]** `code` `src/installer/installed-control.ts:20-43`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/PLAN.md`
- **[[c4]]** `code` `src/installer/dev-payload.ts:74`
