<!-- insrc:artifact ISSUE-7052dfdcd4fbe0c8 -->

# The saved-chat upgrade status panel shows under every chat, not just locked ones

## Reproduction

After the chat-storage upgrade, open any chat in the VS Code chat view, including a new one that can be typed in. Above the message box is the upgrade status panel: 'Saved chats verified. 0 queued messages paused; 0 earlier deliveries need review. 291 retained recovery items.', with its buttons and the 'Retained source items (read-only)' list.

Expected: the panel shows only in locked chats, those opened read-only. An ordinary chat has no panel.

Observed: it shows under every chat.

## Root cause

The chat panel posts the upgrade status after every chat is shown, after a recovery action, when queued messages change and on a status query, without looking at whether the shown chat is read-only. The part that draws the panel reveals it on any status it receives and never hides it again.

## Fix intent

Show the verified status panel (the summary line, its buttons and the retained source items) only while the shown chat is read-only, for whatever reason it is locked, and hide it when the view moves to a chat that can be typed in.

The warning that the upgrade could not be verified, which tells the user how to resume it, keeps showing in every chat: it is a problem to act on, and when the upgrade has not finished there may be no locked chat to show it in.

A consequence to accept: the panel holds the only controls for resuming or skipping messages that the upgrade paused and for reviewing earlier deliveries. A chat that can be typed in and still has such messages would no longer offer those controls. The messages stay saved and are not sent.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/__tests__/qa-migration-browser.test.ts`
