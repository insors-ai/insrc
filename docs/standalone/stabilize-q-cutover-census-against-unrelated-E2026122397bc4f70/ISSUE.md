<!-- insrc:artifact ISSUE-97bc4f704d1d9b4f -->

# Stabilize Q&A cutover census against unrelated process churn

## Reproduction

Actual preservation migration 88d5b42c-3a85-4989-867b-d5e2645c3499 (generation 363dc35a-606b-4e1e-8128-bfc51fdcabde) failed with 'the chat queue could not be prepared: Q&A cutover inventory ownership changed'. Snapshot retained, destination remains schema3, no backup or staged journal, no legacy retirement or active pointer. In a disposable queue fixture on the native host, capture cutover authority, confirm holds=true, start /usr/bin/sleep and capture again. Holds=false, generationChanged=true, sleep was not included as a writer, writer count remained 23. This establishes false invalidation by unrelated process churn, although the actual failed run did not preserve per-census differences to establish the precise process or change that triggered it.

## Root cause

createQaColdStartAuthority includes the entire own-user process list in the generation digest, including unrelated short-lived processes; holds compares that digest on every inventory verification. A non-writer starting or departing can invalidate ownership despite the writer and storage proof being unchanged. The reported error comes from the second check in verifyInventory before the backup in this attempt.

## Fix intent

Maintain a complete fresh native census and fail closed for unreadable or unknown identity, potential supported writers, referenced lifetime and process-group changes, storage inventory, locks, heads or admission changes. Make ownership validity independent of unrelated process churn and improve refusal diagnostics without logging command arguments or chat content. Prove harmless process start/exit does not invalidate authority, relevant writer or descendant and storage/lock drift still refuse, and real supported-scope offline staging can complete amid unrelated process activity. Preserve previous failed migration evidence and requalify affected release before retrying production.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/qa-cutover-census.ts:79-151`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-queue-schema.ts:75-143`
- **[[c3]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:60-64`
- **[[c4]]** `code` `vscode-plugin/src/chat/qa-source-state.ts:34-56`
- **[[c5]]** `code` `vscode-plugin/src/chat/__tests__/qa-queue-fixture.ts:13-23`
- **[[c6]]** `prior-artifact` `BUILD-04c4bdff636fc8b9-s1`
- **[[c7]]** `stakeholder` `Actual user migration failure and native disposable fixture reproduction on 2026-12-23.`
