<!-- insrc:artifact LLD-ccaff8742f67c4ff-s1 -->

# LLD: STORY-ccaff8742f67c4ff-s1 — Show the current prompt in the progress bar; outbox "next" only when messages are queued

## Summary

**Epic:** `show-current-prompt-progress-bar-outbox`
**HLD base run:** `wf-1795967959442-rjr9bx`
**HLD effective hash:** `ccaff8742f67...`

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Interaction with shared contracts](#4-interaction-with-shared-contracts)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Alternatives considered](#7-alternatives-considered)
8. [UX](#8-ux)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone small story — no parent HLD; grounded on the queue feature 2385b826b93bfd27 (outbox panel + progress widget).
**Rollout phase:** standalone
**Owns:** `progress-widget` (progress bar widget)
**Consumes:** `outbox` (outbox view)

## 2. Contract details

**Surface level:** internal

### 2.1 `OutboxView.running (chat-outbox.ts)`

```typescript
running?: { text: string; attachments: number } | undefined on both LegacyOutboxView and SessionOutboxView
```

**Parameters:**
- `rows: readonly QueuedMessage[]` — queue rows incl. the processing one

**Returns:** `OutboxView` — adds this session's processing message as running

**Preconditions:**
- host posts outbox view

**Postconditions:**
- webview can show the current prompt in the progress bar

### 2.2 `renderShell progress markup (chat-panel.ts)`

```typescript
<span class="pprompt" id="insrc-pprompt"></span> between .plabel and .elapsed in #insrc-progress
```

**Returns:** `void` — layout slot for the current prompt

**Preconditions:**
- renderShell emits it

**Postconditions:**
- flex:0 1 auto, ellipsis, empty when idle

### 2.3 `renderOutbox summary policy`

```typescript
next = waiting[0] only when waiting.length>0; progress prompt = v.running snippet
```

**Parameters:**
- `v: OutboxView` — host outbox message

**Returns:** `void` — updates panel summary + progress prompt

**Preconditions:**
- queueOn

**Postconditions:**
- next shown only when queued; prompt in progress bar

## 3. Data model changes

### 3.1 `OutboxView (LegacyOutboxView/SessionOutboxView)` — field-add

optional running?: { text, attachments } carrying this session's processing (current) message; additive, absent-safe

**Call sites:**
- `vscode-plugin/src/chat/chat-outbox.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

## 4. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `outbox` | consumes | renderOutbox reads v.running for the progress prompt and waiting[] for the next snippet |
| `progress-widget` | implements | adds the .pprompt slot between indicators and elapsed; flex:0 1 auto with ellipsis |

## 5. Error paths

**Edge cases**

| Input | Expected |
| :--- | :--- |
| processing row only, nothing queued | progress bar shows the current prompt; outbox panel shows count without any next snippet |
| queued rows + processing row | progress bar shows current prompt; panel summary "N queued · next: ..." |
| no rows at all | panel hidden; progress prompt cleared |
| session-restored | progress prompt cleared, panel rebuilt from the restore |

**Invariants to preserve**

- CHAT_SHELL_PIN and the chat-theme fixture move in the same commit as any shell-text change [[c1]]
- outbox rows keep their exact shape; running is additive and absent-safe for older hosts [[c2]]

## 6. Test strategy

**Test framework:** `node:test via tsx; runShell stub DOM (chat-shell.test.ts) + projector unit tests (chat-outbox.test.ts) + chat-theme fixture; gate runs the pinned Node 22.22.1 tsx command`

**Test levels**

- **unit** — projectors expose running; webview renders prompt slot and queued-only next
  - Subjects: `projectOutbox/projectSessionOutbox set running to this session's processing message (text+attachments), absent otherwise`, `renderOutbox sets #insrc-pprompt from v.running (snippet text, full text in title) and clears it when absent`, `panel summary shows "next: ..." only when waiting.length>0; processing-only shows count without next; empty hides the panel`, `session-restored clears the progress prompt`
- **contract** — shell snapshot pins
  - Subjects: `CHAT_SHELL_PIN chars/bytes/sha256`, `chat-theme before.ids gains insrc-pprompt + .pprompt selector`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `chat shell: progress bar shows the current prompt and the outbox next is queued-only` |
| `ac2` | `chat-outbox: projectors expose running` |

## 7. Alternatives considered

### 7.1 a1: prompt slot in the progress bar — **CHOSEN**

add .pprompt span between indicators and elapsed

new span in #insrc-progress, flex ellipsis

### 7.2 a2: keep next in the panel but label it running

panel summary distinguishes running vs queued

change the fallback label only

## 8. UX

- [UX mock](./ux-mock.html)

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/chat-outbox.ts`
