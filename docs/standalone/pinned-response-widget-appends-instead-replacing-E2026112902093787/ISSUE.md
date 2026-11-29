<!-- insrc:artifact ISSUE-02093787aa320050 -->

# Pinned response widget appends instead of replacing when the last assistant row lacks provenance (latestAssistantPin legacy fallback ignores turnId boundaries)

## Reproduction

Build a transcript where the last assistant row is unstamped (legacy, no turnId) and the previous assistant row is stamped with a different turnId: [{assistant, "ANSWER-2", turnId: "t2"}, {assistant, "TAIL"}] — latestAssistantPin returns text "ANSWER-2TAIL" (the previous response appended). Same with two all-legacy rows from different turns: "LEGACY-1LEGACY-2". When the last row IS stamped, the per-turnId join replaces correctly — that is the observed "sometimes replaces" trigger. On restore, session-restored posts this joined text as the pin, so the pinned widget shows both responses concatenated instead of only the latest. Live webview pin replacement was verified correct across 10 shell scenarios (updatePinned rebuilds on identity change), so the defect is host-side.

## Root cause

latestAssistantPin in vscode-plugin/src/chat/chat-panel.ts: the legacy fallback (lastRow.turnId === undefined) walks back over consecutive non-info assistant rows stopping only at non-assistant or info rows — it never stops at a row that carries a turnId, so it joins rows from different turns into one pin. The stamped path correctly joins only rows with the last row's turnId.

## Fix intent

In the legacy fallback, stop the trailing run at any row with a defined turnId (provenance boundary): `if (prev.role !== 'assistant' || prev.info === true || prev.turnId !== undefined) break;`. Result: the pin is always the last response group only — never an accumulation across turns. All-legacy consecutive unstamped rows (one response split into fragments) still join as one response, so the existing legacy fixture test keeps passing. Add regression tests: (1) mixed provenance (stamped prev + unstamped tail) -> pin text is the tail only; (2) unstamped tail after stamped row does not include the stamped row's text. Run chat-panel.test.ts + typecheck.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/__tests__/chat-panel.test.ts`
