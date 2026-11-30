import { editorViewCtx } from '@milkdown/kit/core';
import { Schema, Fragment } from '@milkdown/kit/prose/model';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { scratchMilkdownCodec, SCRATCH_HOST_TRANSACTION } from '../../scratch-markdown-milkdown.js';
import { scratchCodecProof, scratchIntentDigest } from '../../scratch-markdown-codec.js';
import { createScratchBrowserValidator } from '../../scratch-validation-client.js';
import { preserveScratchEol, checkScratchMarkdownEdit } from '../../scratch-markdown.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { supportedScratchMarkdown, unsupportedScratchMarkdown } from './scratch-markdown-corpus.js';
const workerErrors: string[] = [];
const lifecycle = { created: 0, terminated: 0, urlsCreated: 0, urlsRevoked: 0 };
const RealWorker = Worker;
globalThis.Worker = class extends RealWorker {
  constructor(url: string | URL, options?: WorkerOptions) { super(url, options); lifecycle.created++; this.addEventListener('error', event => workerErrors.push(`${event.message} at ${event.lineno}:${event.colno} ${String(event.error?.stack ?? '')}`)); }
  override terminate(): void { lifecycle.terminated++; super.terminate(); }
};
const createUrl = URL.createObjectURL.bind(URL), revokeUrl = URL.revokeObjectURL.bind(URL);
URL.createObjectURL = value => { lifecycle.urlsCreated++; return createUrl(value); };
URL.revokeObjectURL = value => { lifecycle.urlsRevoked++; revokeUrl(value); };

async function run(): Promise<unknown> {
  const violations: string[] = [];
  document.addEventListener('securitypolicyviolation', event => violations.push(event.violatedDirective));
  const bytes = JSON.parse(document.getElementById('scratch-validator-source')!.textContent!);
  const worker = createScratchBrowserValidator(bytes);
  const root = document.createElement('div'); document.body.append(root);
  const editor = createScratchCrepe({ root }); await editor.create();
  let result: unknown;
  try {
    const live = editor.editor.action(scratchMilkdownCodec);
    const view = editor.editor.action(ctx => ctx.get(editorViewCtx));
    const original = live.parse('# Heading\n\nText **bold**.\n');
    const foreignSchema = new Schema({ nodes: original.type.schema.spec.nodes, marks: original.type.schema.spec.marks });
    const foreign = foreignSchema.nodeFromJSON(original.toJSON());
    const foreignChildren = original.type.create(original.attrs, foreign.content);
    const heading = original.firstChild!;
    const changedHeadingId = original.copy(Fragment.fromArray([heading.type.create({ ...heading.attrs, id: 'other-anchor' }, heading.content, heading.marks), original.lastChild!]));
    const changedLevel = original.copy(Fragment.fromArray([heading.type.create({ ...heading.attrs, level: 2 }, heading.content, heading.marks), original.lastChild!]));
    let foreignIntentRefused = 0;
    for (const invalid of [foreign, foreignChildren]) { try { await scratchIntentDigest(invalid, view.state.schema); } catch { foreignIntentRefused++; } }
    const comparator = { foreignSchema: live.equivalent(original, foreign), foreignChildren: live.equivalent(original, foreignChildren), headingId: live.equivalent(original, changedHeadingId), changedLevel: live.equivalent(original, changedLevel), foreignIntentRefused };
    const rows = [];
    for (const source of [...supportedScratchMarkdown, ...unsupportedScratchMarkdown, '![Exact alt](assets/image.png "caption")\n', '$x$\n\n$$\ny = 2\n$$\n', 'Entities: &copy; &NotEqualTilde; &notit; &semi; &#x1F600;\n']) {
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, live.parse(source).content).setMeta(SCRATCH_HOST_TRANSACTION, true));
      const paragraph = view.state.schema.node('paragraph', null, view.state.schema.text('Actual user transaction 😀.'));
      view.dispatch(view.state.tr.insert(view.state.doc.content.size, paragraph));
      const actual = view.state.doc;
      const draft = live.serialize(actual);
      const expectedIntent = await scratchIntentDigest(actual, view.state.schema);
      const result = await worker.run({ source, draft, expectedIntent, baseKey: '1:' + 'a'.repeat(64), qualification: true });
      const proof = await scratchCodecProof(live, source, actual);
      const expected = checkScratchMarkdownEdit(source, draft, live, actual);
      rows.push({ schema: result.proof?.schema === proof.schema,
        serializer: result.proof?.sourceSerialized === proof.sourceSerialized && result.proof?.draftSerialized === proof.draftSerialized,
        intent: result.proof?.sourceIntent === proof.sourceIntent && result.proof?.draftIntent === proof.draftIntent,
        admission: result.allowed === expected.allowed });
    }
    const whitespace = [];
    const schema = view.state.schema;
    const base = '# Dirty\n';
    const cases = [
      ...['Retain dirty ', ' a', '  a  ', ' ', '\tword\t', 'Literal &copy; <tag> _ \\ 😀 '].map(value => ({ value, marked: false, allowed: true })),
      { value: ' marked ', marked: true, allowed: false },
      { value: 'a \nb', marked: false, allowed: false },
    ];
    for (const [index, item] of cases.entries()) {
      const marks = item.marked ? live.parse('**x**\n').firstChild!.firstChild!.marks : [];
      const actual = schema.node('doc', null, [schema.node('paragraph', null, schema.text(item.value, marks)),
        schema.node('heading', { level: 1 }, schema.text('Dirty'))]);
      const source = index === 1 ? '# Dirty\r\n' : base;
      const draft = preserveScratchEol(source, live.serialize(actual));
      const expectedIntent = await scratchIntentDigest(actual, schema);
      const baseDigest = await scratchBrowserDigest(source);
      const identity = { paneSessionId: 'whitespace_' + index, draftSeq: index + 1, editId: 'edit_' + (index + 1), baseVersion: 1, baseDigest };
      const admission = await worker.run({ source, draft, expectedIntent, identity, baseKey: '1:' + baseDigest, qualification: true });
      const accepted = admission.allowed ? worker.acceptCandidate(admission.ticket) : false;
      const proof = await scratchCodecProof(live, source, actual);
      whitespace.push({ source, draft, expected: item.allowed, allowed: admission.allowed, accepted,
        exact: live.equivalent(actual, live.parse(draft)),
        schema: admission.proof?.schema === proof.schema,
        serializer: admission.proof?.draftSerialized === proof.draftSerialized,
        intent: admission.proof?.draftIntent === proof.draftIntent,
        refusalHasNoTicket: admission.allowed || admission.ticket === undefined });
      worker.discardCandidate(true); // explicit fixture revocation, never simulated host acknowledgement
      const forgedIdentity = { ...identity, draftSeq: index + 100, editId: 'edit_' + (index + 100) };
      const forged = await worker.run({ source, draft, expectedIntent: '0'.repeat(64), identity: forgedIdentity, baseKey: '1:' + baseDigest });
      if (forged.allowed || forged.ticket) throw new Error('Forged whitespace intent acquired proof');
    }
    // Same actual configured serializer at the maximum final UTF8 note bound.
    const count = 1024 * 1024, prefix = '😀'.repeat(Math.floor((count - 7) / 4)) + 'x'.repeat((count - 7) % 4);
    const boundedDocument = (extra: string) => schema.node('doc', null, [schema.node('paragraph', null, schema.text(prefix + extra + ' '))]);
    const bounded = boundedDocument(''), boundedDraft = live.serialize(bounded);
    const boundResult = await worker.run({ source: 'base\n', draft: boundedDraft, expectedIntent: await scratchIntentDigest(bounded, schema), baseKey: 'bound' });
    let overflowRefused = false;
    try { const over = boundedDocument('x'); await worker.run({ source: 'base\n', draft: live.serialize(over), expectedIntent: await scratchIntentDigest(over, schema), baseKey: 'overflow' }); }
    catch { overflowRefused = true; }
    const whitespaceBounds = { bytes: new TextEncoder().encode(boundedDraft).byteLength,
      allowed: boundResult.allowed, exact: live.equivalent(bounded, live.parse(boundedDraft)), overflowRefused };
    const wrongIntent = await worker.run({ source: 'Safe\n', draft: 'Safe\n', expectedIntent: '0'.repeat(64), baseKey: '1:' + 'a'.repeat(64) });
    result = { rows, whitespace, whitespaceBounds, wrongIntent: wrongIntent.allowed, violations, lifecycle, comparator };
  } finally { worker.dispose(); await editor.destroy(); }
  let rejectedAfterDispose = false;
  try { await worker.run({ source: 'Safe\n', draft: 'Safe\n', expectedIntent: '0'.repeat(64), baseKey: '1:a' }); } catch { rejectedAfterDispose = true; }
  return { ...(result as object), rejectedAfterDispose };
}
void run().then(result => location.assign('/result?data=' + encodeURIComponent(JSON.stringify(result))),
  error => location.assign('/result?data=' + encodeURIComponent(JSON.stringify({ error: String(error), workerErrors }))));
