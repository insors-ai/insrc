<!-- insrc:artifact SPEC-57e8aa6bd1c60c7f -->

# Spec: Integrate the rebuilt review parts into design artifact review flows, review the previously supplied reviewer prompts for the different design/artifact review types, add controller-supplied insrc_analyze_step evidence references and summaries, and integrate the newly built security review.

**Category:** requirements

## Intent

Integrate the rebuilt review parts into design artifact review flows, review the previously supplied reviewer prompts for the different design/artifact review types, add controller-supplied insrc_analyze_step evidence references and summaries, and integrate the newly built security review.

Review packet and evidence. The controller's review packet contains pointers only, plus summaries where required; it contains neither evidence content nor pre-digested analysis. The reviewer independently fetches most evidence. For missing or inadequate required evidence, it first attempts to fetch that evidence itself; if unsuccessful, it rejects the review request and states what it demands. The insrc_analyze_step summary is the exception: the reviewer never fetches or produces it for the controller. The controller must supply it, and a missing or lacking summary is rejected with the demand.

Analyzer evidence. Analyzer evidence uses a durable analyzer run reference: the daemon persists a report of the lookups executed for an analyzer run and returns a reference, which the controller supplies with its summary. A controller execution guarantee or summary adequacy alone is insufficient. Admission requires artifact-relevant coverage: the summary must agree with the recorded lookups and sufficiently cover the artifact's scope, dependencies and material impact questions. This is neither fixed requirements per artifact type nor merely a valid run and relevant summary.

Analyzer record lifetime. Durable analyzer records live in the project's `.insrc/tmp` folder. A Story's records are deleted as part of that Story's build approval. Records used by Epic-level design reviews are deleted when the Epic is complete, after all Epic Stories have approved builds, rather than at the first or a designated Story's build approval. Rejected work retains records for rework; explicitly abandoned work has its records deleted. Records are neither retained until explicit record cleanup nor deleted merely because work was rejected.

Review contract. The review contract shares common evidence and verdict rules, applies artifact-specific criteria, and challenges each artifact's own claims. It does not use a fixed checklist for each artifact type or claim-driven review with minimal type guidance. The reviewer receives the full artifact, including the submitter's explanation, and steering instructs it to form an independent view, re-derive findings from source and disregard that narrative. Nothing is structurally stripped, and there is no separate claim-extraction step.

Security review. The security reviewer pass follows the primary pass in every review round. It independently analyses the design's security risks, including network access, file and data access, inbound and outbound connections, and data movement, using code evidence where relevant. It checks whether the design accounts for guardrails and tests of those risks. It covers newly added dependencies, newly exposed services, and new or changed data access, recording applicable / not-applicable / uncertain judgments with reasons per risk family. This is design security with relevant code evidence, without mandatory code security review and without limiting security review to existing code.

Rounds. Evidence admission is a gate: rejection for missing or inadequate evidence never consumes a review round, and there is no separate limit on evidence rejections. There are at most three review rounds. If the gate remains uncleared after the third round, stop for the user's direction, with no automatic fourth round or approval. No user response is required before that limit. Neither counting every rejected request as an attempt nor counting later evidence failures after an initial admission gate is permitted.

Reports and reconciliation. Every round produces a full report for the user. Each finding from the immediately preceding round is reconciled against the controller's corrections list, with reasons and evidence pointers, using confirmed / still-open / contradicted / no-longer-surfaced. Reconciliation is information only and compares only with the preceding round. Material-change-only reconciliation, a concise round report, and replacing the full user-facing report with a summary are excluded.

Findings and verdicts. Findings are classified as correctness, functional-completeness, security, quality or maintainability, with severity HIGH or MED. Anything below those severities is narrative, not a finding. The gate blocks on the current round's HIGH or MED findings. Each checked claim is marked holds / does-not-hold / could-not-verify. could-not-verify never blocks by itself and applies only to evidence that is not required; required evidence that cannot be found causes rejection under the evidence admission rule.

Execution and models. The daemon runs both reviewer passes in the background using its existing per-session worker threads and reports progress to the client over IPC. Neither pass runs in the controller. Models are configured per task, with a review task restored to model configuration. Both passes use exactly the configured models: no override, minimum-tier raising, tier-based refusal or substitution. This does not remove all model restrictions: the security pass retains its read-and-analyze access rule. If its configured model cannot enforce that rule, review stops with a clear message.

Crash recovery. Crash recovery reuses existing review checkpoint writing. Each completed round is checkpointed automatically; resuming does not redo finished rounds and re-runs only the interrupted round. Checkpoint reading for resume and checkpoint writing that works on macOS as well as Linux must be built. The final round's result is saved to durable artifact storage before temporary review files are deleted.

## Scope boundary

Covered artifacts. Design review covers DEF, HLD, LLD, EXT and AMD. SPEC, PLAN and ISSUE are excluded; work going directly from ISSUE to build receives no design review. Code review integration is outside this first scope.

Required prerequisites and fixes in scope: durable analyzer records and cleanup; packet fields for the analyzer summary, its reference and the corrections list; scope and validation support for DEF, HLD, LLD, EXT and AMD, including a standalone LLD; a reviewable AMD representation; a user action to abandon work; running record cleanup at build approval, including listing tracked-Epic BUILD records for approval, on which that cleanup depends; the daemon round cycle, admission gate and three-round cap; complete round reports registered as a document type; macOS-compatible checkpoint writing; design-focused security questions and risk-family judgments; no unbounded wait for a fresh index; and the review model task with removal of tier refusal for review passes. This does not include all known rebuilt-part defects and does not split these required repairs into separate prerequisite work.

Out of scope, to be tracked as a separate bug fix: two code dependency audit defects, because design review does not run that audit. It can report a clean result when nothing was checked, and it runs package-manager configuration commands inside the reviewed repository, which might execute repository code; that execution risk is suspected, not proven.

Repository-verified baseline: analyzer summaries are mostly absent from design artifacts, and finished analyzer runs return no run id or durable record; the built review model lacks analyzer-summary, reference and corrections-list fields; the scope model rejects standalone LLDs and lacks extension and amendment levels; AMD records lack markdown documents; model configuration has no design review task; a declared build-approval cleanup hook is never called; there is no user abandonment action; the round driver lacks a cycle, cap and gate; the review-report document type is unregistered and its output includes only finding id, category and severity. Existing daemon infrastructure already provides per-session worker threads, streaming progress subscriptions over IPC and a design-review task kind. Review checkpoints are written but never read and currently work only on Linux. Security review currently runs within one call, targets code files and lacks design-document questions. With the user's current configuration, security review resolves to unavailable, and only a Claude model currently meets the access rule.

## Non-goals

- Evidence content or pre-digested analysis in the controller's review packet; the packet contains pointers only, plus summaries where required.
- Having the controller gather most evidence instead of the reviewer independently fetching it.
- Rejecting missing or inadequate required evidence before the reviewer attempts to fetch it, except for the controller-supplied insrc_analyze_step summary; proceeding when required evidence cannot be found.
- Having the reviewer fetch or produce the insrc_analyze_step summary for the controller, or admitting a missing or lacking summary.
- Controller execution guarantee or summary adequacy only as alternatives to a durable analyzer run reference backed by a persisted report of executed lookups.
- Storing durable analyzer records outside <project>/.insrc/tmp, or retaining a Story's records beyond that Story's build approval.
- Deleting Epic-level design review records at the first Story's build approval or at a designated Story's build approval instead of when the Epic is complete after all its Stories have approved builds.
- Design security and mandatory code security, or existing code security only; design security instead uses code evidence where relevant.
- Fixed checklist for each artifact type, or claim-driven review with minimal type guidance, instead of shared evidence and verdict rules with artifact-specific criteria and challenges to the artifact's own claims.
- Fixed analyzer requirements per artifact type, or accepting merely a valid run and relevant summary, instead of artifact-relevant coverage consistent with recorded lookups.
- Retaining analyzer records until explicit record cleanup, or deleting them on rejection or abandonment as a combined rule; rejected work retains records for rework, while explicitly abandoned work deletes them.
- Code review integration in this first scope.
- Including SPEC, PLAN and ISSUE; including all eight artifact types; or limiting design review to DEF, HLD and LLD only. Work going directly from ISSUE to build receives no design review.
- Counting every rejected request toward three attempts, or counting later evidence failures after an initial admission gate. Evidence rejections never consume review rounds and have no separate limit.
- An automatic fourth review round or automatic approval when the gate remains uncleared after the third round; requiring a user response before that limit.
- Material-change reconciliation and a concise round report, or a full reconciliation record with only a user-facing summary. Every preceding-round finding is reconciled, and the user receives the full round report every round.
- Using reconciliation as a gate or comparing reconciliation against rounds beyond the immediately preceding round.
- The controller running the primary reviewer pass or both reviewer passes; the daemon runs both.
- Forcing high-tier models, keeping current tier rules for review passes, overriding configured review models, raising them to a minimum tier, refusing review passes on tier grounds, or substituting models.
- Removing all model restrictions or bypassing the security pass's read-and-analyze access rule; review stops clearly if the configured security model cannot enforce it.
- Including all known rebuilt-part defects, or tracking the required prerequisites and relevant fixes as separate prerequisite work.
- Fixing the two code dependency audit defects in this scope: a clean result when nothing was checked, and package-manager configuration commands inside the reviewed repository that might execute repository code. They require a separate bug fix; repository-code execution is suspected, not proven.
- Findings below HIGH or MED severity, finding categories outside correctness / functional-completeness / security / quality / maintainability, or gate blocking based on findings outside the current round. Lower-severity observations are narrative.
- Redoing completed rounds during crash recovery, deleting temporary review files before the final result is durably stored, or replacing existing checkpoint writing instead of reusing it and adding resume reading and macOS support.
- Structurally stripping the submitter's explanation, a separate claim-extraction step, or treating the submitter's narrative as a substitute for independently re-deriving findings from source.
- Blocking the gate solely on could-not-verify, or using could-not-verify for missing required evidence instead of rejecting the request.
- Running reviews outside the daemon's existing per-session background worker infrastructure, omitting IPC progress, or waiting without a bound for a fresh index.

## Citations

- **[[c1]]** `step-output` `s1`
