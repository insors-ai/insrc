<!-- insrc:artifact BUILD-4070496962fd438d-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-01T15:16:01.096Z  ·  **Updated:** 2026-12-02T09:23:33.834Z

**Commit:** fff2a68c4

## Summary

Fourth-review fixes for t5: a package with no known installed version is only ever an unresolved lead (never a confirmed finding, never clean, whatever the audit range); a source-less scoped npm package is not vouched for, since user and global npm settings can send its scope to another registry; the provider test's lockfile now holds the package the audit reports. Earlier fixes stay: per-instance provenance for matches, an unknown audit registry vouches for nothing, .npmrc quoted-name decoding.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✗ `t3`
- ✓ `t4`
- ✗ `t5`
- ✗ `t6`
- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/agent/providers/__tests__/cli-readonly-session.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/agent/providers/cli-provider.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/daemon/tools/builtins/pkg/index.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/daemon/tools/reviewed-repo-env.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/lockfile-export.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/collect-dependency-advisories.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/dependency-advisories.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/lockfile-export.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/audit-workspace.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/audit-workspace.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/pre-story-hostile-repository.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/hostile-repository.live.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/hostile-repository.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/daemon/tools/__tests__/approval-class-mapping.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/artifact-write-inventory.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/content-identity.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/npmrc-registry.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/closure-coverage.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/add-governed-approval-gated-correction-action-E20261130bbdd10cf/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/add-governed-approval-gated-correction-action-E20261130bbdd10cf/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/sequence-diagram.html` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/daemon-run-design-reviews-verifiable-evidence-E2026120157e8aa6b/SPEC.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/fix-vibe-enabled-tools-flag-values-E202611299583f52f/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/fix-vibe-enabled-tools-flag-values-E202611299583f52f/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/fix-vibe-enabled-tools-flag-values-E202611299583f52f/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/fix-vibe-enabled-tools-flag-values-E20261129b7d778dc/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/manage-project-temp-storage-E20261202bae722a7/SPEC.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/read-vibe-read-only-denial-wording-E2026112986123266/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/read-vibe-read-only-denial-wording-E2026112986123266/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/read-vibe-read-only-denial-wording-E2026112986123266/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/report-skipped-package-managers-unverified-coverage-E202612018564c5c3/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/report-skipped-package-managers-unverified-coverage-E202612018564c5c3/S001/BUILD.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/report-skipped-package-managers-unverified-coverage-E202612018564c5c3/S001/TESTS.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/show-current-prompt-progress-bar-outbox-E202611292a9322e0/S001/ux-mock.html` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/ISSUE.md` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/shared/managed-temp-authority.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/shared/paths.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
- `src/workflow/security-review/__tests__/dependency-sbom-evidence-provider.test.ts` — **insrc-build** (2026-12-02T09:23:33.834Z)
