<!-- insrc:artifact ISSUE-3e5a3ba316fc9a7a -->

# Audit and gate the security review step as a repository-modifying call

## Reproduction

Run `npx tsx --test src/daemon/__tests__/repo-call-audit.test.ts`. Expected: all tests pass. Observed: the first test fails because the registered step tools include `insrc_security_review_step` but the step-phase inventory does not (`+ actual - expected: - 'insrc_security_review_step'`). `src/daemon/__tests__/repo-call-table.test.ts` fails for the same reason. Separately, a fresh `insrc_security_review_step` call is never checked by the daemon's repository gate, although it writes verification receipts into the repository it names.

## Root cause

The security review step tool was registered on 2026-11-25 without being added to the repository-call audit. The test inventory `stepPhases()` in `src/daemon/__tests__/helpers/call-inventory.ts` lists six phase-driven tools and asserts that list equals the registered step tools, so the seventh makes it fail; it also reads only enum phases, while this tool declares its single phase as a literal `'start'`. `STEP_PHASE_AUDIT` in `src/daemon/repo-call-audit.ts` has no `security-review-step.start` row. The start phase persists verification receipts into the repository (`persistVerificationReceipt` in `src/workflow/security-review/run-security-review.ts:253` and `src/workflow/security-review/run-security-review.ts:262`, writing under the repo in `src/workflow/review-round/receipt-record.ts:146`), so it is a modifying call. Because the step host gates only the tools in `GATED_STEP_TOOLS` (`src/daemon/steps/host.ts:106`: workflow and build steps), the repository gate never checks it.

## Fix intent

List the security review step in the step-phase inventory (accepting a single literal phase) and in the audit as a modifying call whose repository is its `repoPath` argument. Have the step host apply the existing repository gate to it, so a fresh call naming a missing, relative or unregistered repository is refused before the review runs. A resumed call, which carries only its continuation state, is passed through unchanged to the step, which re-checks the repository itself. The two audit tests pass again.

## Citations

- **[[c1]]** `code` `src/daemon/__tests__/helpers/call-inventory.ts:15-30` — "insrc_review_step: 'design-review-step', insrc_code_review_step: 'code-review-step',"
- **[[c2]]** `code` `src/daemon/repo-call-audit.ts:332` — "export const STEP_PHASE_AUDIT: Readonly<Record<string, AuditEntry>> = {"
- **[[c3]]** `code` `src/daemon/steps/host.ts:106` — "const GATED_STEP_TOOLS: Readonly<Record<string, string>> = { insrc_workflow_step: 'workflow-step', insrc_build_step: 'build-step' };"
- **[[c4]]** `code` `src/workflow/security-review/run-security-review.ts:253` — "await persistVerificationReceipt(repoPath, { ...ident, now: opts.now, ...(explicitIdent ? {} : { standalone: true }) }, receipt);"
- **[[c5]]** `code` `src/mcp/server.ts:807` — "phase: z.literal('start').describe('The only phase this tool has.'),"
- **[[c6]]** `code` `src/daemon/repo-call-gate.ts:34` — "export const FILE_MODIFYING_METHODS"
- **[[c7]]** `code` `src/workflow/review-round/receipt-record.ts:146` — "export function persistVerificationReceipt("
