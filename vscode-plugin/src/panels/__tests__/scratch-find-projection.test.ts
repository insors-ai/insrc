import test from 'node:test';
import assert from 'node:assert/strict';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { SCRATCH_NOTE_BYTES, scratchUtf8Bytes } from '../scratch-editor-protocol.js';
import { projectScratchFind, mapScratchFindRange, scratchFindOffsetAtPosition, ScratchFindSuperseded, SCRATCH_FIND } from '../scratch-find.js';
// The configured parser is normally hosted in a browser worker. Supply its
// standard EventTarget global API in this isolated Node test process; schema,
// parser and document nodes remain the actual pinned production ones.
const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const current = () => true;

test('live projection maps Unicode inline marks prose tables literal code and owned captions exactly', async () => {
  const source = '# Heading\n\nA **bold** [label](https://hidden-url.invalid/path) and `inline`.\n\n| One | Two |\n| --- | --- |\n| Cell | Other |\n\n```text\nfirst\nfolded release\nlast\n```\n\n![secret-alt](hidden-image.png "Visible caption")\n\n$privateFormula$\n';
  const doc = codec.parse(source), before = codec.serialize(doc), projection = await projectScratchFind(doc, { current });
  assert.equal(projection.document, doc); assert.equal(codec.serialize(doc), before);
  for (const text of ['Heading','A bold label and inline.','One','Two','Cell','Other','first\nfolded release\nlast','Visible caption']) assert.ok(projection.text.includes(text), text);
  for (const hidden of ['hidden-url','hidden-image','secret-alt','privateFormula','**bold**']) assert.ok(!projection.text.includes(hidden), hidden);
  const from = projection.text.indexOf('bold label'), range = { from, to: from + 'bold label'.length };
  const mapped = mapScratchFindRange(projection, range); assert.ok(mapped); assert.equal(mapped.length,1);
  assert.equal(mapped[0]!.kind,'text'); assert.equal(doc.textBetween(mapped[0]!.from,mapped[0]!.to),'bold label');
  const codeFrom = projection.text.indexOf('folded release'), code = mapScratchFindRange(projection,{from:codeFrom,to:codeFrom+14})!;
  assert.equal(code.length,1); assert.equal(code[0]!.kind,'code');
  assert.equal(doc.nodeAt(code[0]!.nodePosition)!.textContent.slice(code[0]!.from,code[0]!.to),'folded release');
  const captionFrom = projection.text.indexOf('Visible caption'), caption = mapScratchFindRange(projection,{from:captionFrom,to:captionFrom+15})!;
  assert.equal(caption.length,1); assert.equal(caption[0]!.kind,'caption');
  assert.equal(doc.nodeAt(caption[0]!.nodePosition)!.attrs['caption'].slice(caption[0]!.from,caption[0]!.to),'Visible caption');
  assert.equal(scratchFindOffsetAtPosition(projection,mapped[0]!.from),from);
  assert.equal(scratchFindOffsetAtPosition(projection,code[0]!.nodePosition+1+code[0]!.from),codeFrom);
  assert.equal(scratchFindOffsetAtPosition(projection,caption[0]!.nodePosition),captionFrom);
});
test('projection refuses structural and surrogate-crossing ranges without losing adjacent inline matches', async () => {
  const doc = codec.parse('😀é **marked**\n\nNext  \nline\n'), projection = await projectScratchFind(doc,{current});
  assert.ok(mapScratchFindRange(projection,{from:0,to:2})); assert.equal(mapScratchFindRange(projection,{from:1,to:2}),undefined);
  const separator = projection.text.indexOf('\0'); assert.ok(separator > 0);
  assert.equal(mapScratchFindRange(projection,{from:separator-1,to:separator+1}),undefined);
  assert.equal(mapScratchFindRange(projection,{from:separator,to:separator+1}),undefined);
  const hardbreak = projection.text.indexOf('Next')+4; assert.equal(projection.text[hardbreak],'\0');
  assert.equal(mapScratchFindRange(projection,{from:hardbreak-1,to:hardbreak+2}),undefined);
  assert.equal(mapScratchFindRange(projection,{from:0,to:projection.text.length+1}),undefined);
  assert.equal(scratchFindOffsetAtPosition(projection,doc.content.size),projection.text.length);
});
test('full-bound projection yields cooperatively without serialization or truncating Unicode content', async () => {
  for (const text of ['x'.repeat(SCRATCH_NOTE_BYTES),'😀'.repeat(SCRATCH_NOTE_BYTES/4)]) {
    const doc = codec.parse(text); let clock = 0, yields = 0;
    Object.defineProperty(doc,'toJSON',{value:()=>{throw new Error('Find must not serialize');}}); Object.freeze(doc);
    const p = await projectScratchFind(doc,{current,now:()=>clock++,yieldWork:async()=>{yields++;}});
    assert.equal(p.document,doc); assert.equal(p.text,text+'\0'); assert.equal(scratchUtf8Bytes(p.text),SCRATCH_NOTE_BYTES+1);
    assert.ok(yields>1); assert.ok(p.segments.length<=1); assert.ok(mapScratchFindRange(p,{from:0,to:text.length}));
  }
});
test('projection cancels superseded immutable documents and refuses over-bound projection explicitly', async () => {
  const old = codec.parse('old '.repeat(20000)); let live = true, clock = 0, yields = 0;
  await assert.rejects(projectScratchFind(old,{current:()=>live,now:()=>clock++,yieldWork:async()=>{yields++;live=false;}}),ScratchFindSuperseded);
  assert.equal(yields,1);
  const latest = codec.parse('Latest'); assert.equal((await projectScratchFind(latest,{current})).text,'Latest\0');
  await assert.rejects(projectScratchFind(latest,{current:()=>false}),ScratchFindSuperseded);
  const huge = latest.type.schema.nodes['doc']!.create(null,latest.type.schema.nodes['paragraph']!.create(null,latest.type.schema.text('x'.repeat(SCRATCH_FIND.projectionBytes+1))));
  await assert.rejects(projectScratchFind(huge,{current}),/projection exceeds/);
});

test('real projection work slices include final assembly for full-bound long and fragmented documents', async t => {
  const schema = codec.parse('x').type.schema;
  const paragraph = schema.nodes['paragraph']!, docType = schema.nodes['doc']!;
  const long = docType.create(null, paragraph.create(null, schema.text('x'.repeat(SCRATCH_NOTE_BYTES))));
  const unit = 'x'.repeat(98), count = Math.floor(SCRATCH_NOTE_BYTES / 100);
  const fragmented = docType.create(null, Array.from({length:count}, () => paragraph.create(null,schema.text(unit))));
  for (const [shape, doc] of [['long',long],['fragmented',fragmented]] as const) {
    const slices: number[] = []; let start = performance.now();
    const projection = await projectScratchFind(doc,{current,yieldWork:async()=>{
      slices.push(performance.now()-start);
      await new Promise<void>(resolve=>setImmediate(resolve)); start=performance.now();
    }});
    slices.push(performance.now()-start); // Includes return/final assembly, not just intermediate yields.
    const maximum = Math.max(...slices); t.diagnostic(JSON.stringify({shape,slices,maximum,textUnits:projection.text.length}));
    assert.ok(maximum <= SCRATCH_FIND.sliceMs,`${shape} work slice ${maximum}ms exceeds ${SCRATCH_FIND.sliceMs}ms`);
    assert.ok(projection.text.length>SCRATCH_NOTE_BYTES*0.98);
    assert.equal(projection.document,doc);
  }
});
