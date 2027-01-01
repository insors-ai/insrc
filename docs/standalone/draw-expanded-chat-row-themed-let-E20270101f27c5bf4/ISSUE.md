<!-- insrc:artifact ISSUE-f27c5bf466e2668d -->

# Draw an expanded chat row themed and let its own button close it

## Reproduction

In the VS Code dev chat, open a chat with a saved diff or a long command result and press the row's 'show all' button. Observed: the whole row appears in a plain box that does not look like the chat's own diff widget or command row, nothing on the row or the box closes it again (only opening another row replaces it), and the control is a text button reading 'show all' (or 'open diff' for a diff over 16 MB). Expected: the expansion is drawn as the chat draws the row, the same icon-only round button closes it, and both buttons are icon-only like the chat's other controls.

## Root cause

The expander in vscode-plugin/src/chat/row-expand.ts built the expansion from bare pre elements (head, body, note) styled by .insrc-expanded rules in chat-panel.ts, so it never went through the renderers in vscode-plugin/src/chat/render-registry.ts that give diff and command rows their theme; it also kept no record of which row was open and the row's button only ever posted expand-row. The buttons in render-registry.ts set a text label and its CSS was a plain link-coloured block.

## Fix intent

Draw the expansion with the chat's own renderer (a diff with every line in the diff widget, a command result unfolded), show in the row's own button whether its row is open, make a second press of that button remove the expansion, and make the 'show all' and 'open diff' buttons round icon-only buttons with a hover label and accessible name. No new message or saved-data change.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/row-expand.ts` — "rowExpandWebviewSource"
- **[[c2]]** `code` `vscode-plugin/src/chat/render-registry.ts` — "function expandable(node,meta)"
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts` — ".insrc-expanded{"
- **[[c4]]** `prior-artifact` `commits 0f344da42 and b3843f89d` — "fix(build): s1/t11 an expanded row is drawn themed"
