<!-- insrc:artifact BUILD-4070496962fd438d-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-01T15:16:01.096Z  ·  **Updated:** 2026-12-02T07:25:47.286Z

**Commit:** a7d4c42c5

## Summary

Second-review fixes: a lockfile's public-registry releases are vouched for only when the audit asks a public registry, and with no registry resolved nothing is vouched for; a range the audit printed for a package whose installed version is unknown can name a match but is never taken for the version of a clean instance; the collector's launches take cargo-audit by its own checked path.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✗ `t6`
- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/agent/providers/__tests__/cli-readonly-session.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/agent/providers/cli-provider.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/daemon/tools/builtins/pkg/index.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/daemon/tools/reviewed-repo-env.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/lockfile-export.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/collect-dependency-advisories.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/dependency-advisories.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/lockfile-export.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/audit-workspace.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/audit-workspace.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/pre-story-hostile-repository.md` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/hostile-repository.live.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/hostile-repository.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/daemon/tools/__tests__/approval-class-mapping.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/artifact-write-inventory.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/content-identity.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/npmrc-registry.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
- `src/workflow/security-review/__tests__/closure-coverage.test.ts` — **insrc-build** (2026-12-02T07:25:47.286Z)
