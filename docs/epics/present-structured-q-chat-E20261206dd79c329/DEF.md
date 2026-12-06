<!-- insrc:artifact DEF-dd79c32976299859 -->

# Epic: present-structured-q-chat

## Summary

**Flavor:** enhancement
**Seeded from:** `SPEC-9925f4f08d08cb29`
**Tracker:** [insors-ai/insrc#542](https://github.com/insors-ai/insrc/issues/542)

Let agents present navigable questions inside insrc chat and let users answer them as one deliberate response. Support clear choices, freeform feedback and explicit rejection or cancellation, while preserving unfinished answers and keeping agent work serial.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)

## 1. Problem

Developers answering an agent in insrc chat must interpret prose or isolated selection prompts rather than a coherent set of questions. They lack a consistent way to navigate related decisions, distinguish mandatory answers from optional feedback, review all answers before sending, or decline the request explicitly. Existing selection, conversation persistence and queue mechanisms do not express the full range of grouped choices and freeform responses, leaving unfinished answer state, agent continuation and ordinary queued messages without one agreed Q&A behavior. [[c1]] [[c2]] [[c3]]

## 2. Functional requirements

- **E20261206dd79c329:FR001** — Agents can present single questions and tabbed question groups with yes/no, one-choice, multiple-choice and freeform answer types.
- **E20261206dd79c329:FR002** — Agents configure required/optional status and feedback alongside choices or as an alternative through a clearly defined typed request contract.
- **E20261206dd79c329:FR003** — Users can navigate, revise drafts and explicitly submit a whole valid group; unresolved required questions prevent submission.
- **E20261206dd79c329:FR004** — Users can explicitly Reject or Cancel a request and the agent receives that outcome without fabricated answers or approval.
- **E20261206dd79c329:FR005** — Questions and unsubmitted answers restore automatically with chat, while submitted responses remain fixed and readable.
- **E20261206dd79c329:FR006** — Ordinary chat messages queue while Q&A is pending, with no overlapping agent interaction; responses and queued messages continue serially.

**s1:**

- **E20261206dd79c329:S001:FR001** — Agents can request all agreed question types and answer rules consistently.
- **E20261206dd79c329:S001:FR002** — Invalid requests are diagnosed without creating actionable questions or implied decisions.

**s2:**

- **E20261206dd79c329:S002:FR001** — Users can navigate and revise single or grouped questions with appropriate selection and freeform controls.
- **E20261206dd79c329:S002:FR002** — Users explicitly submit a valid complete group or explicitly reject/cancel it.

**s3:**

- **E20261206dd79c329:S003:FR001** — Pending requests and drafts restore automatically with chat.
- **E20261206dd79c329:S003:FR002** — Resolved outcomes stay immutable and corrections remain separate messages.

**s4:**

- **E20261206dd79c329:S004:FR001** — Ordinary messages queue while Q&A is pending without cancelling it.
- **E20261206dd79c329:S004:FR002** — Q&A outcomes and queued messages reach the agent serially without duplicate or cross-session continuation.

## 3. Non-goals

- **Editing submitted answers in place or rewinding subsequent agent work.** — Corrections are new chat messages, preserving the submitted response.
- **Concurrent clarification or overlapping agent interactions while Q&A is pending.** — Ordinary chat remains sendable but queues until the pending request resolves.
- **Automatic submission or implicit approval from restore, selection, ordinary chat, Reject or Cancel.** — Only an explicit valid Submit delivers answers; cancellation/rejection have distinct nonapproval outcomes.
- **Replacing the chat engine, existing queue, or native CLI subscription/authentication model.** — Reuse the live chat foundations; this epic adds a structured interaction framework.
- **Building a new JetBrains chat client or supporting the deprecated insrc-ide fork.** — The live navigable chat renderer is VS Code; JetBrains currently delegates conversation to external AI hosts. Shared backend interfaces must remain aligned if touched.
- **Implementation during definition or choosing detailed layout and transport APIs here.** — Definition precedes approved HLD/LLD, mocks and tracked build.

## 4. Assumptions

- `high` Existing VS Code selection event/rendering, session pending requests and queue waiting are reusable integration foundations; exact extension points must be verified in design. [[c2]]
- `high` Restoration is normal chat-widget behavior and must preserve questions and drafts without a separate user recovery flow. [[c1]]
- `med` No native JetBrains insrc chat renderer is established by source inspection; external-host review/configuration surfaces must not be mistaken for chat. [[c4]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | stakeholder | Honor approved SPEC-9925f4f08d08cb29 without reopening settled interaction requirements. | [[c1]] |
| `k2` | contract | Agent requests use a typed JSON schema with clearly defined properties for question types, requiredness and feedback; users explicitly submit whole groups. | [[c1]] |
| `k3` | invariant | No overlapping agent interactions: ordinary chat queues while Q&A is pending and processes serially after explicit Submit, Reject or Cancel. | [[c1]] |
| `k4` | contract | Restore questions and draft answers with chat without implicit submission; submitted answers are immutable and corrections are new messages. | [[c1]] |
| `k5` | invariant | Preserve existing approval authority, queue ownership, session targeting and provider authentication; generic Q&A must not bypass artifact approval or tool-permission gates. | [[c5]] |
| `k6` | convention | Reuse current selection/session/queue behavior compatibly rather than assuming daemon chat registry implements the live IDE agent loop. | [[c3]] |

## 6. Stories

### 6.1 STORY-dd79c32976299859-s1 — Let agents present clearly defined questions

**User value:** `size: M`

Agents can reliably request the same supported question types and answer rules across insrc chat providers.

**Extends:** [[c7]]

**Acceptance criteria:**

- **ac1:** Given An agent requests a single question or question group, when The request uses supported question types and valid configuration, then Chat recognizes one request with its questions, options, requiredness and feedback rules intact.. _(operationalizes `k1`, `k2`)_
- **ac2:** Given An agent requests yes/no, single choice, multiple choice or freeform questions, when It marks each required or optional and configures accompanying or alternative feedback, then The accepted request preserves exactly those answer rules through presentation and response validation.. _(operationalizes `k1`, `k2`)_
- **ac3:** Given An agent request has malformed or unsupported configuration, ambiguous identities or inconsistent answer rules, when Chat receives it, then It is not treated as an actionable valid request, no response or approval is fabricated, and a useful diagnostic is available.. _(operationalizes `k2`, `k5`)_
- **ac4:** Given An existing chat uses legacy selection cards or receives ordinary assistant text, when Structured Q&A support is added, then Existing supported interactions continue to work without being silently reinterpreted as Q&A or approval.. _(operationalizes `k5`, `k6`)_

### 6.2 STORY-dd79c32976299859-s2 — Answer navigable questions and submit a group

**User value:** `size: L`

Users can work through related questions, review draft answers, and explicitly answer or decline them inside chat.

**Depends on:** `s1`

**Extends:** [[c7]]

**Acceptance criteria:**

- **ac1:** Given A valid single question or tabbed question group, when The user navigates and enters radio, checkbox, yes/no, feedback or freeform answers, then Each control follows the agent's configuration, tab navigation preserves edits, and requiredness and completion are clear.. _(operationalizes `k1`, `k2`)_
- **ac2:** Given A required question lacks a valid answer under its selection and feedback rules, when The user attempts group submission, then Submission is prevented, the affected question is identified, optional omissions remain allowed, and draft answers are preserved.. _(operationalizes `k2`)_
- **ac3:** Given All required questions are valid, when The user explicitly clicks Submit, then The whole group is submitted as one response reflecting the final drafts; individual selection or tab changes never submit.. _(operationalizes `k2`, `k5`)_
- **ac4:** Given A pending Q&A request, when The user explicitly chooses Reject or Cancel, then The corresponding non-answer outcome is recorded and communicated to the agent without implied answers or approval, including when required questions are unanswered.. _(operationalizes `k1`, `k5`)_
- **ac5:** Given The user navigates chat using a keyboard or active VS Code theme, when They interact with the question widget, then Question controls, tabs, validation feedback and terminal actions remain keyboard accessible, labelled and legible within the existing chat panel.. _(operationalizes `k1`, `k6`)_

### 6.3 STORY-dd79c32976299859-s3 — Restore unfinished answers and preserve submitted decisions

**User value:** `size: M`

Users keep their progress across normal chat restoration and can inspect what they actually submitted.

**Depends on:** `s2`

**Extends:** [[c7]]

**Acceptance criteria:**

- **ac1:** Given A pending question group with edited draft answers, when The chat is switched away and reopened, its panel reloads, or the daemon restarts, then The questions and saved draft answers restore through ordinary chat state with no separate recovery action or automatic submission.. _(operationalizes `k4`)_
- **ac2:** Given A submitted, rejected or cancelled request, when Chat history is restored or the request is replayed, then The recorded outcome remains fixed and readable, pending controls do not revive, and the agent does not receive a duplicate response.. _(operationalizes `k4`, `k5`)_
- **ac3:** Given A submitted answer that the user wishes to correct, when The user sends a follow-up correction, then The original response remains unchanged and the correction enters the normal serial chat flow as a new message.. _(operationalizes `k3`, `k4`)_
- **ac4:** Given Different sessions or stale views display question state, when An old draft or response action arrives after resolution or against a different session, then It cannot overwrite a resolved outcome or another session's drafts and a clear current state is returned.. _(operationalizes `k4`, `k5`)_

### 6.4 STORY-dd79c32976299859-s4 — Continue the agent without overlapping queued chat

**User value:** `size: L`

Users can keep sending messages while answering questions without interrupting the Q&A or causing simultaneous agent work.

**Depends on:** `s2`, `s3`

**Extends:** [[c7]]

**Acceptance criteria:**

- **ac1:** Given A Q&A request is pending, when The user sends ordinary chat messages, then Those messages are queued in their existing order, the request and drafts remain pending, and no overlapping agent interaction starts.. _(operationalizes `k3`, `k6`)_
- **ac2:** Given A pending Q&A request with queued ordinary chat messages, when The user submits, rejects or cancels the group, then The agent receives that outcome through the originating interaction, and queued chat proceeds serially without overtaking the outcome or duplicating a continuation.. _(operationalizes `k2`, `k3`, `k5`)_
- **ac3:** Given Resolution or agent continuation is interrupted by reload, disconnection or process loss, when Chat restores and resumes, then The accepted outcome is not lost or blindly replayed, pending requests still block overlapping work, and ambiguous delivery is surfaced before unsafe continuation.. _(operationalizes `k3`, `k4`, `k5`)_
- **ac4:** Given The agent uses a supported chat provider and also encounters tool permissions or workflow artifact approvals, when It requests and receives structured Q&A answers, then The agreed behavior works end to end while preserving the independent explicit permission and artifact approval gates; generic Submit never grants unrelated authority.. _(operationalizes `k5`, `k6`)_

## 7. References

- **[[c1]]** `prior-artifact` `docs/standalone/present-structured-q-insrc-chat-E202612069925f4f0/SPEC.md`
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:528`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-queue-worker.ts:42`
- **[[c4]]** `code` `jetbrains-plugin/src/main/resources/META-INF/plugin.xml:330`
- **[[c5]]** `convention` `AGENTS.md`
- **[[c6]]** `code` `vscode-plugin/src/chat/session-store.ts:171`
- **[[c7]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Graph pass returned chat queue, pending/session stores, render-registry/webview-channel and daemon session candidates. Broad concept retrieval was low confidence and index incomplete, so no caller com"
- **[[c8]]** `step-output` `s2`
- **[[c9]]** `step-output` `s1`
- **[[c10]]** `step-output` `s3`

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/present-structured-q-insrc-chat-E202612069925f4f0/SPEC.md`
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:528`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-queue-worker.ts:42`
- **[[c4]]** `code` `jetbrains-plugin/src/main/resources/META-INF/plugin.xml:330`
- **[[c5]]** `convention` `AGENTS.md`
- **[[c6]]** `code` `vscode-plugin/src/chat/session-store.ts:171`
- **[[c7]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Graph pass returned chat queue, pending/session stores, render-registry/webview-channel and daemon session candidates. Broad concept retrieval was low confidence and index incomplete, so no caller com"
- **[[c8]]** `step-output` `s2`
- **[[c9]]** `step-output` `s1`
- **[[c10]]** `step-output` `s3`
