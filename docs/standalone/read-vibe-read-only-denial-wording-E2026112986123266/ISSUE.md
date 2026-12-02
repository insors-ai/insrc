<!-- insrc:artifact ISSUE-861232660a458098 -->

# Read the Vibe read-only denial-wording pattern from daemon config, not an undocumented no-default env var

## Reproduction

1. Install/run the daemon and VS Code plugin normally (no special environment variables set -- the default state for every real end user). 2. Trigger a read-only Vibe session that calls qualifyReadOnlyCapability (src/shared/vibe-adapter.ts:775-834), e.g. via createVibeAdapter's read-only snapshot or a read-only MCP-tool-access request. 3. Observed: qualification immediately returns status:'unavailable' with reason 'structural denial probe: INSRC_VIBE_ENABLED_TOOLS_DENIAL_WORDING is not configured -- qualification cannot confirm a policy denial without it' -- reproduced directly against the live daemon/binary in this session. 4. Expected: the read-only MCP-tool-access feature Story s2 shipped should work out of the box for a default installation, using a sensible built-in denial-wording pattern, with the ability to override it only when an operator's installed vibe version actually needs a different one.

## Root cause

structuralDenialWording() (src/shared/vibe-adapter.ts:566-577) reads the denial-wording regex EXCLUSIVELY from process.env['INSRC_VIBE_ENABLED_TOOLS_DENIAL_WORDING'] (line 571), with no default value and no fallback: if the variable is unset or empty, the function returns { status: 'unconfigured' }, and qualifyReadOnlyCapability's own short-circuit (vibe-adapter.ts:785-786) then returns 'unavailable' before ever spawning a probe. This is the ONLY production read of this setting; its two real callers (qualifyReadOnlyCapability, createVibeAdapter, both in vibe-adapter.ts) inherit the same gap. Because no installer, daemon config, or VS Code plugin setting currently sets this environment variable, qualification is dead-on-arrival for every real end-user installation -- confirmed live in this session: with the variable unset, a direct call to qualifyReadOnlyCapability against the real installed vibe 3.1.4 binary returned exactly the 'is not configured' reason. A live reproduction with the variable set to the project's own test-fixture value ('denied|not enabled') let qualification proceed further, confirming this wording still matches the real installed binary's current denial messages (e.g. 'Tool call denied: ...', '...needs approval, which a headless run cannot give') -- so a safe, working default is known and available, but is not shipped.

## Fix intent

Add the denial-wording setting as a new entry in the daemon's existing CONFIG_CATALOG (src/config/config-catalog.ts), following the same convention already used by every other daemon setting there, with a default value of the live-confirmed wording (equivalent to /denied|not enabled/i). Change structuralDenialWording() in src/shared/vibe-adapter.ts to read this value from the daemon's config store (the same store.ts / settings-catalog.ts / config.catalog IPC path other settings use) instead of process.env, so a fresh install needs zero configuration for qualification to function. An operator may still override the pattern via the config value (e.g. through the IDE settings surface the config.catalog IPC backs) for an installed vibe version whose denial wording differs. Update the existing unit tests that currently set/restore the env var as their own fixture (src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts, cli-provider-vibe-adapter.test.ts, cli-vibe.test.ts, src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts, vibe-adapter-readonly-argv.test.ts) to seed the config value instead, and retain deps.structuralDenialWordingForTests as the direct test-only override it already is.

## Citations

- **[[c1]]** `code` `src/shared/vibe-adapter.ts:566-577`
- **[[c2]]** `code` `src/shared/vibe-adapter.ts:785-786`
- **[[c3]]** `code` `src/shared/vibe-adapter.ts:775-834`
- **[[c4]]** `code` `src/shared/vibe-adapter.ts:1296-1388`
- **[[c5]]** `code` `src/config/config-catalog.ts`
- **[[c6]]** `code` `src/config/settings-catalog.ts`
- **[[c7]]** `code` `src/config/store.ts`
- **[[c8]]** `step-output` `Live reproduction in this session: qualifyReadOnlyCapability against the installed vibe 3.1.4 binary with INSRC_VIBE_ENABLED_TOOLS_DENIAL_WORDING unset returned status:'unavailable', reason 'structural denial probe: INSRC_VIBE_ENABLED_TOOLS_DENIAL_WORDING is not configured'; with it set to 'denied|not enabled', qualification proceeded past that short-circuit and the real binary's denial messages matched that pattern.`
- **[[c9]]** `stakeholder` `User in this session: "this should be picked up from a config not env" -- explicit direction that the fix must read from the daemon's config store, not an environment variable.`
