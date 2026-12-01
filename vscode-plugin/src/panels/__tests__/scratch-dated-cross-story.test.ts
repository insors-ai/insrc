import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { checkScratchMarkdown, checkScratchMarkdownEdit, scratchSourceCodec } from '../scratch-markdown.js';
import { projectScratchFind } from '../scratch-find.js';
import { ScratchFindIndex } from '../scratch-find-worker.js';
import { projectScratchpad, scratchpadCard } from '../../../../src/scratchpads/projection.js';
import { HOME_SCRATCHPAD_SCOPE } from '../../../../src/shared/scratchpad-identity.js';
const events = new EventTarget();
Object.assign(globalThis, { addEventListener:events.addEventListener.bind(events), removeEventListener:events.removeEventListener.bind(events), dispatchEvent:events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const stamp = '2026-12-01T20:15:00.000+05:30';
const text = `# Original 🧪 title\n\n## 2026-12-01\n\n### ${stamp}\n\n<br />\n\n## Undated\n\n_original legacy_\n`;
test('dated empty paragraphs retain source authority and rendered Find excludes their raw marker', async () => {
 for (const source of [text, text.replaceAll('\n','\r\n')]) {
  const document=codec.parse(source), before=document.toJSON();
  for (const verifier of [codec,scratchSourceCodec]) assert.equal(checkScratchMarkdown(source,verifier).allowed,true);
  assert.equal(codec.equivalent(document,codec.parse(codec.serialize(document))),true);
  const projection=await projectScratchFind(document,{current:()=>true});
  assert.equal(new ScratchFindIndex(projection.text,'<br />').total,0);
  assert.equal(new ScratchFindIndex(projection.text,stamp).total,1);
  assert.equal(new ScratchFindIndex(projection.text,'original legacy').total,1);
  const edited=source.replace('_original legacy_','_original legacy appended_');
  assert.equal(checkScratchMarkdownEdit(source,edited,codec,codec.parse(edited)).allowed,true);
  assert.equal(checkScratchMarkdownEdit(source,edited,scratchSourceCodec,scratchSourceCodec.parse(edited)).allowed,true);
  assert.deepEqual(document.toJSON(),before,'Read and Find never rewrite the original document');
  assert.equal(source.includes(stamp),true);
  for (const hostile of ['<br>','<BR />','<br onload="x" />','<script>run()</script>']) assert.equal(checkScratchMarkdown(source.replace('<br />',hostile),codec).allowed,false,hostile);
 }
});
test('saved dated Markdown keeps H1 title three physical preview lines and complete raw marker search text', () => {
 for (const content of [text,text.replaceAll('\n','\r\n')]) {
  const bytes=Buffer.from(content), source={ref:{repo:HOME_SCRATCHPAD_SCOPE,stableId:'original.md'},filePath:'/fixture/original.md',bytes,content,sourceDigest:createHash('sha256').update(bytes).digest('hex'),stat:{isFile:true,ino:1,mtimeMs:1,size:bytes.length,identity:{dev:'1',ino:'1',mtimeNs:'1',ctimeNs:'1'}}};
  const row=projectScratchpad(source), card=scratchpadCard(row);
  assert.equal(row.title,'Original 🧪 title');assert.equal(card.titleDisplay,row.title);
  assert.deepEqual(row.previewLines,['## 2026-12-01','',`### ${stamp}`]);
  assert.equal(card.previewText,`## 2026-12-01\n\n### ${stamp}`);
  assert.equal(row.foldedBody.includes('<br />'),true,'Saved raw-source search retains marker beyond preview');
  assert.equal(row.foldedBody.includes('_original legacy_'),true);
  assert.equal(row.foldedBody.includes('unsaved-only'),false);
  assert.deepEqual(source.bytes,bytes);assert.equal(source.content,content);
 }
 const long=text.replace('Original 🧪 title','🧪'.repeat(129)),bytes=Buffer.from(long);
 const row=projectScratchpad({ref:{repo:HOME_SCRATCHPAD_SCOPE,stableId:'long.md'},filePath:'/fixture/long.md',bytes,content:long,sourceDigest:'a'.repeat(64),stat:{isFile:true,ino:1,mtimeMs:1,size:bytes.length,identity:{dev:'1',ino:'1',mtimeNs:'1',ctimeNs:'1'}}});
 const card=scratchpadCard(row);assert.equal(Array.from(card.titleDisplay).length,128);assert.equal(card.titleDisplay.endsWith('…'),true);assert.equal(row.title,'🧪'.repeat(129));
});
