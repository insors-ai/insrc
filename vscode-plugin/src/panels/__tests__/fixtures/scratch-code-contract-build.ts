/** Direct public contract fixtures install their own controller after inspecting original callbacks.
 * This build-only substitution never enters the production bundle or native acceptance path. */
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Plugin } from 'esbuild';
export const manualCodeFocusFixture: Plugin = { name: 'manual-public-focus-contract', setup(builder) {
  builder.onLoad({filter: /scratch-editor-webview\.ts$/}, async args => {
    const original = await readFile(args.path, 'utf8');
    const registration = '  attachScratchCodeFocus(crepe);';
    if (original.split(registration).length !== 2) throw Error('Expected exactly one production focus registration');
    return {contents: original.replace(registration, ''), loader: 'ts', resolveDir: dirname(args.path)};
  });
} };
