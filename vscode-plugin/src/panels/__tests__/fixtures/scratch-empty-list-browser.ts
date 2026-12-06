import { editorViewCtx } from '@milkdown/kit/core';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { checkScratchMarkdownEdit, inspectScratchSyntax } from '../../scratch-markdown.js';

const root = document.createElement('main'); root.className = 'scratch-pane'; document.body.append(root);
const source = '# Notes\n\nBody.\n';
const editor = createScratchCrepe({ root, defaultValue: source });
const inputs: { type: string; trusted: boolean; key?: string; data?: string | null }[] = [];
for (const type of ['beforeinput', 'keydown']) root.addEventListener(type, event => {
  inputs.push({ type, trusted: event.isTrusted, ...(event instanceof KeyboardEvent ? { key: event.key } : {}), ...(event instanceof InputEvent ? { data: event.data } : {}) });
}, true);
const api = {
  ready: false,
  inspect: () => editor.editor.action(ctx => {
    const doc = ctx.get(editorViewCtx).state.doc, codec = scratchMilkdownCodec(ctx), draft = codec.serialize(doc);
    return { source, draft, doc: doc.toJSON(), parsed: codec.parse(draft).toJSON(), inputs, unsupported: inspectScratchSyntax(draft).unsupported,
      equivalent: codec.equivalent(doc, codec.parse(draft)), admission: checkScratchMarkdownEdit(source, draft, codec, doc) };
  }),
  finish: async () => { await editor.destroy(); const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = 'finished'; document.body.append(pre); },
};
(globalThis as unknown as { emptyListProbe: typeof api }).emptyListProbe = api;
void editor.create().then(() => { api.ready = true; }).catch(error => {
  const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error); document.body.append(pre);
});
