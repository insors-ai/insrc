<!-- insrc:artifact LLD-e48813af5ed4f9e0-s1 -->

# LLD: STORY-e48813af5ed4f9e0-s1 — Make the docs-review presented strip a collapsible panel, collapsed by default

## Summary

**Epic:** `make-docs-review-presented-strip-collapsible`
**HLD base run:** `wf-1795878447668-fsq72h`
**HLD effective hash:** `e48813af5ed4...`

In the VS Code docs-review panel document view, the "Presented for review (N):" strip in the header becomes a native <details>/<summary> disclosure: collapsed by default (no open attribute is ever emitted or set), the summary carries the existing count label, and the disclosure body holds the same one-button-per-document row that posts open-doc. With fewer than two presented documents the strip stays hidden entirely, exactly as today. The change is confined to the webview shell of vscode-plugin/src/chat/docs-review-panel.ts (markup, CSS, and the rvPresented renderer) plus its test file; the SHELL_BASELINE hash pin in docs-review-panel.test.ts moves in the same commit with a declared reason, as the test header requires. No host-side, protocol, daemon, persisted-state, or migration need.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. Epic impact analysis

**Does not apply**: Standalone story; no other Story of this Epic has an approved BUILD.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `rvPresented(list)`

```typescript
function rvPresented(list){…} — webview script in the docs-review shell
```

**Parameters:**
- `list: string[] | undefined` — presented artifact ids carried on the docs-content message (m.presented)

**Returns:** `void` — fills the disclosure summary with the count label, rebuilds the button list, shows or hides the details

**Preconditions:**
- #insrc-rv-presented details + summary + list hosts exist in the shell markup

**Postconditions:**
- list<2 → display:none, closed; list>=2 → shown, closed (no open), summary "Presented for review (N):", one .rv-pbtn per id wired to open-doc

## 4. Data model changes

### 4.1 `insrc-rv-presented shell element` — invariant-change

span → details/summary/list markup; collapsed by default; no schema or persisted-state change

```
none (webview markup only)
```

**Call sites:**
- `vscode-plugin/src/chat/docs-review-panel.ts:2429`
- `vscode-plugin/src/chat/docs-review-panel.ts:1887-1893`
- `vscode-plugin/src/chat/docs-review-panel.ts:2188-2199`

## 5. Error paths

**Error cases**

- **no presented list or <2 ids** (recoverable)
  - Detection: list.length<2 guard
  - Response: display:none, closed
  - User impact: no strip, as today
- **shell edited without moving the pin** (recoverable)
  - Detection: SHELL_BASELINE t1 hash test
  - Response: loud test failure naming the delta
  - User impact: none at runtime

**Edge cases**

| Input | Expected |
| :--- | :--- |
| exactly 2 presented | shown, collapsed, summary "Presented for review (2):", two buttons |
| 1 presented | no strip (unchanged) |
| reload in place | strip rebuilt; expanded state resets to closed — acceptable, presented set only changes on a new present |

**Invariants to preserve**

- undefined [[undefined]]
- undefined [[undefined]]
- undefined [[undefined]]
- undefined [[undefined]]

## 6. Test strategy

**Test framework:** `node:test via the repo harness — vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts on pinned Node 22.22.1`

**Test levels**

- **unit** — shell source assertions: details/summary markup for #insrc-rv-presented, no open attribute, count label, >1 guard, open-doc wiring; SHELL_BASELINE recomputed and declared in the same commit
  - Subjects: `renderShellFor(SHELL_BASELINE.nonce)`, `rvPresented source`, `SHELL_BASELINE pin`
- **integration** — host-side presented-list behavior unchanged (docs-content presented payload, list-row opens not presentations, dispose clears)
  - Subjects: `createDocsReviewHost posted docs-content payloads`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `shell contains <details id="insrc-rv-presented"> with summary and no open attribute — collapsed by default` |
| `ac2` | `rvPresented source keeps label + list.length<2 guard + open-doc posts` |
| `ac3` | `SHELL_BASELINE t1 passes with recomputed sha256/chars/bytes` |

## 7. Alternatives considered

### 7.1 a1: Native details/summary disclosure — **CHOSEN**

Wrap #insrc-rv-presented in <details><summary>Presented for review (N):</summary><buttons></details>, closed by default

Change the shell markup at docs-review-panel.ts:2429 from a span to <details class="rv-presented" id="insrc-rv-presented"><summary id="insrc-rv-presented-sum"></summary><div id="insrc-rv-presented-list" class="rv-presented-list"></div></details>; restyle .rv-presented as a disclosure (summary cursor:pointer like .rv-hist); rvPresented fills the summary with the count label and the buttons into the list div, keeps the <2 guard (details stays display:none), never sets .open.

### 7.2 a2: JS toggle button

Keep the span, add a chevron that toggles a hidden class on the button row

Add a toggle button to the header strip and a hidden class on the button row, with JS state in the webview (optionally persisted via vs.setState).

**Rejected because:** JS toggle adds state and a second disclosure mechanism for no gain over native details

### 7.3 a3: Fold into the section chooser

List presented documents in the existing #insrc-docs-sections chooser

Reuse the section-chooser dropdown to also list presented documents.

**Rejected because:** repurposes the section chooser (headings) — out of scope

## 8. References

- **[[c1]]** `code` `vscode-plugin/src/chat/docs-review-panel.ts:2429` — "<span id="insrc-rv-presented" class="rv-presented" role="list" aria-label="documents presented for review by the chat"></span>"
- **[[c2]]** `code` `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts:1250-1279` — "SHELL_BASELINE pin; header comment: a task that LEGITIMATELY changes the shell updates these three constants in the same commit that changes it, and says why."
- **[[c3]]** `code` `vscode-plugin/src/chat/docs-review-panel.ts:2464` — "<details id="insrc-rv-hist" class="rv-hist"><summary id="insrc-rv-hist-sum"></summary>"
- **[[c4]]** `code` `vscode-plugin/src/chat/docs-review-panel.ts:2194` — "label.textContent='Presented for review ('+list.length+'):'"
