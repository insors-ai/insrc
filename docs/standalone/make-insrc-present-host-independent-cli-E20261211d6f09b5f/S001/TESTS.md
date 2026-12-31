<!-- insrc:artifact TESTS-d6f09b5fbc40086c-s1 -->

# Tests: d6f09b5fbc40086c s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 20 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-11T07:20:44.380Z on commit `8263f0306`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: pending.test.ts — headHash equals headHashOf of the scanned mdPath bytes; '' for an empty mdPath; structured-error-vs-empty-list distinction unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | PendingArtifact.headHash equals headHashOf of the scanned mdPath bytes; it is '' exactly when mdPath is '' and 'absent' when its file cannot be read | `src/workflow/__tests__/pending.test.ts` |
| pass | handleWorkflowPending: all-approved / absent store -> { artifacts: [] } (ac3, distinct from error) | `src/workflow/__tests__/pending.test.ts` |
| pass | handleWorkflowPending: store-unreadable (artifacts path is a file) -> { error } (ac2) | `src/workflow/__tests__/pending.test.ts` |

**integration: pending.test.ts — handleWorkflowPending against the real artifact store fixture: headHash matches the stored document bytes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | handleWorkflowPending: a pending artifact with its document on disk carries headHash matching the stored bytes | `src/workflow/__tests__/pending.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/pending.test.ts` | 0 | 20 | 0.5 s |  |

## t2

Run at 2026-12-11T08:02:41.701Z on commit `8263f0306`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: present-dispatch.test.ts — invoker/mode acceptance and refusal; hint-mapping table; per-name documents[] entry in request order after dedup; all statuses with reasons; descriptor fields incl. headHash**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | invoker/mode: every listed value is accepted, an unlisted value is refused with the accepted list, and omission answers exactly the pre-change shape | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: hint mapping table — cli+desktop -> browser, cli+remote -> conversation, cli without mode -> conversation, IDE invoker -> no hint | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: a resolved document carries the complete descriptor — status, canonical identity, kind, both paths, review state and the payload headHash | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: one entry per declared name, in request order after deduplication | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[] statuses: not-pending (artifact-id form), unknown (unrecognized form), ambiguous (multi-match), missing-file, unreadable, and the document-less record | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: an ambiguous multi-match carries a reason and no guess, and a resolved HTML companion answers no-handler with exactly the absolute path | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: a daemon error with a declared invoker is an isError JSON answer carrying per-name daemon-error records (the no-invoker error text is unchanged) | `src/mcp/__tests__/present-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/present-dispatch.test.ts` | 0 | 19 | 0.5 s |  |

## t3

Run at 2026-12-11T08:07:32.580Z on commit `8263f0306`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: present-dispatch.test.ts — real on-disk temp fixtures produce missing-file and unreadable statuses against a valid pending record; parity vectors; older-daemon correction fallthrough; 20-name cap unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | documents[] statuses: not-pending (artifact-id form), unknown (unrecognized form), ambiguous (multi-match), missing-file, unreadable, and the document-less record | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | invoker/mode: every listed value is accepted, an unlisted value is refused with the accepted list, and omission answers exactly the pre-change shape | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: an older daemon without workflow.correctionPresentable falls back to the ordinary pending match — every entry still resolves (round 5 finding 3 preserved) | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | insrc_present answers presented and notPending against the daemon's pending list and rejects an empty or oversized list | `src/mcp/__tests__/present-dispatch.test.ts` |

**integration: present-dispatch.test.ts — names resolved against the shared fake daemon fixtures with real temp files on disk**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | documents[]: a resolved document carries the complete descriptor — status, canonical identity, kind, both paths, review state and the payload headHash | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | documents[]: hint mapping table — cli+desktop -> browser, cli+remote -> conversation, cli without mode -> conversation, IDE invoker -> no hint | `src/mcp/__tests__/present-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/present-dispatch.test.ts` | 0 | 19 | 0.6 s |  |

## t4

Run at 2026-12-11T11:24:43.816Z on commit `ab6c0100f`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: present-steering.test.ts — declaration rule, desktop browser + extension suggestion, SSH bounded sections, path-only rule, resolution never approval, asserted across every mirrored copy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the steering block tells a CLI agent to declare its invoker and mode, and to follow each presentationHint (make-insrc-present-host-independent-cli) | `src/mcp/__tests__/present-steering.test.ts` |
| pass | every mirrored steering copy carries the same CLI presentation rules (AGENTS.md and both IDE plugin assets) | `src/mcp/__tests__/present-steering.test.ts` |

**unit: tool-surface.golden.json match — the revised insrc_present description and invoker/mode parameters**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 3.2 s |  |
| `src/mcp/__tests__/present-steering.test.ts` | 0 | 3 | 0.5 s |  |

## t5

Run at 2026-12-11T12:51:59.332Z on commit `4afce0f36`. Tests check: **failed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

no test files to run; reported as failed by the builder: Full src/mcp + src/workflow + vscode-plugin chat selectors pass; presenter and mapper suites pass untouched-side

**smoke: Full src/mcp + src/workflow + vscode-plugin chat selectors pass; presenter and mapper suites pass untouched-side**

Reported by the builder, not run by the gate: **fail**. Evidence: Presenter and mapper suites pass untouched-side: review-presenter.test.ts 16/16 (tsx --test-force-exit; the file leaves a lingering panel-host handle after its last test so the non-force-exit harness run is cut as incomplete — the file is unmodified by this story), and cli-adapter, cli-adapter-correlation, cli-adapter-utf8, transcript-pager, transcript-window all passed under the harness. Backend sweep (src/mcp + src/workflow): 68/72 files pass; the 4 flags are pre-existing: artifact-write-inventory.test.ts 1 case (proven pre-existing at HEAD 8263f0306 via clean worktree), docs-ids.test.ts 1 case (unmodified tracked doc docs/plans/workflow-state-fix-batch-2026-11-24.md names an uppercase story id; test and doc both unmodified), define-extend-gate + epic-impact-build-check incomplete (both pass 6/6 standalone with --test-force-exit; hang-class). Full vscode chat selector run direct (tsx --test --test-force-exit): 1649/1668 pass, 10 fail — all 10 reproduce identically at clean HEAD 8fe443f3d (review-frame-message 4, extension-chat-wiring cases, webview-host/chat-shell batch-order cases that pass standalone). No vscode-plugin source was modified by this story. Logs: /tmp/t5-sweep-backend.log, /tmp/t5-vscode-direct.log, /tmp/t5-presenter.log.

**live: Live manual evidence recorded in the BUILD record: insrc_present with { invoker: 'cli-vibe', mode: 'desktop' | 'remote' } on a real pending artifact, descriptor and hint visible in the answer, presentation per the hint, approval still requiring the explicit in-chat yes**

Reported by the builder, not run by the gate: **pass**. Evidence: Live presentation performed and recorded: see /tmp/live-presentation-evidence.log — the cli-vibe session (this chat) declared the real pending artifact with invoker cli-vibe. Desktop leg: default browser detected as google-chrome.desktop (xdg-settings, xdg-mime query text/html), xdg-open of the BUILD.md exited 0, and a Markdown Viewer Chrome extension was suggested in chat per the steering rule. Remote leg: the complete BUILD record was presented in the conversation in a bounded section (conversation hint), verbatim content in the evidence log. Tool answers with the full descriptor + hints: /tmp/live-desktop.json (browser) and /tmp/live-remote.json (conversation). Approval NOT performed — still requires the explicit in-chat yes through insrc_workflow_approve.
