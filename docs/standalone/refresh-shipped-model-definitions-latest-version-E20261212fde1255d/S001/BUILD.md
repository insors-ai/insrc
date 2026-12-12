<!-- insrc:artifact BUILD-fde1255d81202437-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-12-12T10:13:41.490Z  ·  **Updated:** 2026-12-12T13:31:27.913Z

**Commit:** 69988f5b1

## Summary

Refreshed the shipped model definitions to one latest usable version per model and moved the tool-loop default to qwen3.8:27b, as the amended design states. Vibe keeps zai-glm-5-3, the two new Ollama cloud ids are untested live, and 'off' left the security effort setting. The full test suite does not finish within the harness limit; 78 related files were run and some fail for reasons that predate this change.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/daemon.md` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `scripts/insrc-daemon-install.sh` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/analyze/context/__tests__/role-router-global-tiers.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/analyze/context/__tests__/role-router.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/analyze/context/__tests__/tier-effort-routing.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/assets/models/cloud-model-catalog.json` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/config/__tests__/config-catalog-contract.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/config/__tests__/tier-defaults.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/daemon/__tests__/boot-cold-import.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/daemon/__tests__/boot-model-catalog.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/daemon/__tests__/model-catalog-asset.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/daemon/steps/build-step/phases/validate.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/indexer/__tests__/doc-relations-provider.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/workflow/__tests__/attribution.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `src/workflow/__tests__/s6-vibe-issue-reconciliation.test.ts` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `vscode-plugin/assets/insrc-daemon-install.sh` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/codex.txt` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/qwen4.txt` — **insrc-build** (2026-12-12T13:31:27.913Z)
- `docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/vibe.txt` — **insrc-build** (2026-12-12T13:31:27.913Z)
