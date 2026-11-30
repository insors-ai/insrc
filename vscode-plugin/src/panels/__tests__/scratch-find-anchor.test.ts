import test from 'node:test';
import assert from 'node:assert/strict';
import { Schema } from '@milkdown/kit/prose/model';
import { Transform } from '@milkdown/kit/prose/transform';
import { ScratchFindSession, type ScratchFindObservation } from '../scratch-find-client.js';
import { scratchFindEngine } from '../scratch-find-worker.js';
import type { ScratchFindReply } from '../scratch-find.js';

const schema = new Schema({ nodes: {
  doc: { content: 'block+' }, paragraph: { content: 'text*', group: 'block' },
  code: { content: 'text*', group: 'block', code: true },
  'image-block': { group: 'block', atom: true, attrs: { caption: { default: '' } } }, text: { group: 'inline' },
} });
const settle = async (): Promise<void> => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
function harness(observe?: (event: ScratchFindObservation) => void, kind: 'caption' | 'text' | 'code' = 'caption') {
  let document = schema.node('doc', null, [schema.node('paragraph', null, schema.text('lead')),
    kind === 'caption' ? schema.node('image-block', { caption: '😀 alpha alpha alpha' }) :
      schema.node(kind === 'code' ? 'code' : 'paragraph', null, schema.text('😀 alpha alpha alpha'))]);
  const replies: ScratchFindReply[] = [];
  let receive = (_value: unknown): void => {};
  const engine = scratchFindEngine(reply => replies.push(reply));
  const session = new ScratchFindSession({ session: 'anchors', document: () => document, caret: () => 1,
    viewport: () => ({ from: 0, to: document.content.size }), changed: () => {}, observe,
    createWorker: () => ({ post: engine, listen: message => { receive = message; return () => {}; }, terminate: () => {} }),
  });
  return { session, change(edit: (tr: Transform) => Transform): void {
    const tr = edit(new Transform(document)); document = tr.doc;
    session.documentChanged(at => tr.mapping.map(at, 1), at => { const result = tr.mapping.mapResult(at, 1); return { position: result.pos, deleted: result.deleted }; });
  }, drain(): void { let bound = 20; while (replies.length && bound-- > 0) receive(replies.shift()); assert.ok(bound > 0); } };
}

test('mapped caption anchor survives coalesced edits while Searching and rejects changed or replaced owners', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] }); const h = harness(), s = h.session;
  try {
    s.open(); s.setQuery('alpha'); context.mock.timers.tick(75); await settle(); h.drain();
    s.move(1); s.move(1); h.drain(); assert.equal(s.current!.result.index, 2, 'rapid navigation still accumulates the pending target');
    h.change(tr => tr.insert(1, schema.text('x')));
    assert.equal(s.current, undefined); assert.equal(s.state.phase, 'searching');
    h.change(tr => tr.insert(1, schema.text('y')));
    context.mock.timers.tick(100); await settle(); h.drain();
    assert.equal(s.current!.result.index, 2, 'caption-local UTF16 offset survives both source mappings');
    assert.equal(s.current!.reveal, false);
    // Replacing an owner with identical content is still owner loss, not
    // authority to carry the former caption-local occurrence into it.
    h.change(tr => tr.replaceWith(8, 9, schema.node('image-block', { caption: '😀 alpha alpha alpha' })));
    context.mock.timers.tick(100); await settle(); h.drain(); assert.equal(s.current!.result.index, 0);
    s.move(1); s.move(1); h.drain(); assert.equal(s.current!.result.index, 2);
    h.change(tr => tr.setNodeMarkup(8, undefined, { caption: 'alpha alpha' }));
    context.mock.timers.tick(100); await settle(); h.drain(); assert.equal(s.current!.result.index, 0);
    assert.equal(s.current!.result.total, 2);
    h.change(tr => tr.delete(8, 9));
    context.mock.timers.tick(100); await settle(); h.drain(); assert.equal(s.state.phase, 'no-match');
  } finally { s.dispose(); }
});

test('logical prose and code anchors retain their occurrence across coalesced leading edits', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  for (const kind of ['text', 'code'] as const) {
    const h = harness(undefined, kind), s = h.session;
    try {
      s.open(); s.setQuery('alpha'); context.mock.timers.tick(75); await settle(); h.drain();
      s.move(1); s.move(1); h.drain(); assert.equal(s.current!.result.index, 2);
      h.change(tr => tr.insert(1, schema.text('x'))); h.change(tr => tr.insert(1, schema.text('y')));
      context.mock.timers.tick(100); await settle(); h.drain();
      assert.equal(s.current!.result.index, 2, kind); assert.equal(s.current!.reveal, false);
    } finally { s.dispose(); }
  }
});

test('private observation exceptions and mutated metadata cannot alter Find ownership or results', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const phases: string[] = [];
  const h = harness(event => { phases.push(event.phase); if (event.current) event.current.from = 999999; throw Error('Diagnostic callback failure'); });
  try {
    h.session.open(); h.session.setQuery('alpha'); context.mock.timers.tick(75); await settle(); h.drain();
    const current = h.session.current!; assert.equal(current.result.total, 3);
    assert.ok(current.result.current!.from < 999999); assert.equal(h.session.canReveal(current), true);
    assert.ok(phases.includes('scheduled') && phases.includes('worker-post') && phases.includes('presentation'));
    h.session.revealed(current); assert.equal(h.session.canReveal(current), false); assert.equal(h.session.isCurrent(current), true);
  } finally { h.session.dispose(); }
});

test('live reveal permission is consumed and revoked without invalidating current paint', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] }); const h = harness(), s = h.session;
  try {
    s.open(); s.setQuery('alpha'); context.mock.timers.tick(75); await settle(); h.drain();
    const completed = s.current!; assert.equal(s.canReveal(completed), true);
    s.revealed(completed); assert.equal(s.isCurrent(completed), true); assert.equal(s.canReveal(completed), false);
    s.move(1); h.drain(); const next = s.current!; assert.equal(s.canReveal(next), true);
    s.revealed(completed); assert.equal(s.canReveal(next), true, 'obsolete completion cannot consume the new intent');
    s.stopReveal(); assert.equal(s.isCurrent(next), true); assert.equal(s.canReveal(next), false);
    s.viewportChanged(); h.drain(); assert.equal(s.canReveal(s.current!), false);
  } finally { s.dispose(); }
});
