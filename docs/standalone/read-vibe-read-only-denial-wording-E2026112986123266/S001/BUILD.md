<!-- insrc:artifact BUILD-861232660a458098-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T14:22:49.384Z  ·  **Updated:** 2026-11-29T14:43:06.590Z

**Commit:** fe4504b35

## Scope

Read the Vibe read-only denial-wording pattern from daemon config, not an undocumented no-default env var. Add the setting as a new entry in the daemon's existing CONFIG_CATALOG (src/config/config-catalog.ts) with a default value of the live-confirmed wording (/denied|not enabled/i). Change structuralDenialWording() in src/shared/vibe-adapter.ts to read this value from the daemon's config store instead of process.env, so a fresh install needs zero configuration. An operator may still override it via the config value. Update the existing unit tests that set/restore the env var as their own fixture to seed the config value instead.

## Triage rationale

Exactly one production call site reads the env var (vibe-adapter.ts:571), two real callers (qualifyReadOnlyCapability, createVibeAdapter), reuses the existing CONFIG_CATALOG/settings-catalog.ts/store.ts mechanism verbatim -- single-file production edit plus test-fixture updates.

## Summary

Third validate round. Commit fe4504b35 closes the two remaining gaps the second round found: (1) vibe-adapter-readonly-argv.test.ts's and vibe-adapter-readonly-qualification.test.ts's createVibeAdapter() calls asserting the s1 placeholder's "no qualified capability yet" throw now pass vibeConfigPathForTests pointing at a nonexistent path, so the assertion no longer depends on whatever vibe.enabledToolsDenialWording the host's real ~/.insrc/config.json happens to hold (an empty/invalid host override would previously have thrown a different, denial-wording-specific message instead). (2) config-catalog-contract.test.ts's two hardcoded FROM_CONFIG.length assertions (44) are updated to 45, matching the one new vibe.enabledToolsDenialWording catalog row added by the original fix (commit 5e69b2036). tsc --noEmit clean; all 65 tests across the 6 affected files (the 5 from the prior rounds plus config-catalog-contract.test.ts) pass.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/agent/providers/__tests__/cli-provider-vibe-adapter.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/agent/providers/__tests__/cli-vibe.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/config/config-catalog.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/shared/vibe-adapter.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/agent/providers/cli-provider.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
- `src/config/__tests__/config-catalog-contract.test.ts` — **insrc-build** (2026-11-29T14:43:06.590Z)
