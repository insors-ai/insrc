import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from '../scratchpad-identity.js';
import { HOME_SCRATCHPAD_SCOPE as pluginScope, type ScratchpadRef as PluginRef } from '../../../vscode-plugin/src/chat/scratch-identity.js';

test('shared scratch identity and plugin compatibility export preserve the existing home scope and basename type', async () => {
  assert.equal(pluginScope, HOME_SCRATCHPAD_SCOPE);
  assert.equal(HOME_SCRATCHPAD_SCOPE, 'insrc:scratchpads:home');
  const ref: ScratchpadRef = { repo: HOME_SCRATCHPAD_SCOPE, stableId: '20261129-note.md' };
  const compatible: PluginRef = ref;
  assert.deepEqual(compatible, ref);
  for (const id of ['note.md', '20261129-a_b.c-2.md', 'a'.repeat(252) + '.md']) assert.ok(isScratchpadId(id));
  for (const id of ['', '.hidden.md', '../note.md', 'a/b.md', 'a\\b.md', '/a.md', 'a.txt', 'a'.repeat(253) + '.md', null]) assert.equal(isScratchpadId(id), false);
  const shared = await readFile(new URL('../scratchpad-identity.ts', import.meta.url), 'utf8');
  const list = await readFile(new URL('../scratchpad-list.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(shared + list, /from\s+['"][^'"]*(?:vscode|vscode-plugin)/);
});
