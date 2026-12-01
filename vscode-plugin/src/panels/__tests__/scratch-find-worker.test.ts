import test from 'node:test';
import assert from 'node:assert/strict';
import { ScratchFindIndex, scratchFindEngine } from '../scratch-find-worker.js';
import { SCRATCH_FIND, parseScratchFindReply, type ScratchFindReply } from '../scratch-find.js';
import { SCRATCH_NOTE_BYTES, scratchUtf8Bytes } from '../scratch-editor-protocol.js';
const base = { channel: SCRATCH_FIND.channel, session: 'pane', workerEpoch: 1, docGeneration: 1, queryGeneration: 1 };
const scan = (text: string, query: string, requestId=1, anchor=0) => ({ ...base,kind:'scan' as const,requestId,text,query,anchor });
const pairs = (index: ScratchFindIndex) => Array.from({length:index.total},(_,i)=>{const r=index.at(i);return [r.from,r.to];});

test('literal worker index preserves Unicode and treats regex-looking queries as data', () => {
  const cases: [string,string,number[][]][] = [
    ['a.a A.A','.a',[[1,3],[5,7]]], ['[a] aa','[a]',[[0,3]]], ['x\\y\\x','\\',[[1,2],[3,4]]],
    ['😀A😀a','😀a',[[0,3],[3,6]]], ['K k K','k',[[0,1],[2,3],[4,5]]], ['é é','é',[[0,1]]],
    ['İ i','i',[[2,3]]], ['ababa','aba',[[0,3]]], ['x\0y xy','xy',[[4,6]]], ['a  b a b','a b',[[5,8]]],
    ['..* .*','.*',[[1,3],[4,6]]], ['  ',' ',[[0,1],[1,2]]], ['none','absent',[]],
  ];
  for (const [text,query,expected] of cases) assert.deepEqual(pairs(new ScratchFindIndex(text,query)),expected,{text,query});
  for (const query of ['', '\n', '\0', 'x'.repeat(4097), '\ud800']) assert.throws(()=>new ScratchFindIndex('text',query),/Invalid/);
  assert.throws(()=>new ScratchFindIndex('x'.repeat(SCRATCH_FIND.projectionBytes+1),'x'),/Invalid/);
  const errors: ScratchFindReply[] = [];
  const receive = scratchFindEngine(reply => errors.push(reply));
  for (const [i, query] of ['', '\n', '\0', 'x'.repeat(4097), '\ud800'].entries()) {
    receive(scan('text', query, i + 1));
    const reply = errors.at(-1)!;
    assert.ok(parseScratchFindReply(reply));
    assert.equal(reply.kind, 'error');
    assert.ok(reply.kind === 'error' && /single-line Unicode query.*4096/.test(reply.message));
    assert.equal(reply.requestId, i + 1);
  }
  assert.equal(errors.length, 5);
});
test('dense full-bound index retains every match within pages and returns bounded non-detaching windows', () => {
  const index = new ScratchFindIndex('x'.repeat(SCRATCH_NOTE_BYTES),'x');
  assert.equal(index.total,SCRATCH_NOTE_BYTES); assert.ok(index.byteLength<=SCRATCH_FIND.indexBytes);
  for (let i=0;i<index.total;i+=4096) assert.deepEqual(index.at(i),{from:i,to:i+1});
  assert.deepEqual(index.at(index.total-1),{from:index.total-1,to:index.total});
  assert.equal(index.anchor(12345),12345); assert.equal(index.anchor(index.textLength),0);
  const first=index.window(0,index.textLength,index.total); assert.equal(first.index,0); assert.equal(first.ranges.length,2000);
  const last=index.window(index.textLength-10,index.textLength,-1); assert.equal(last.index,index.total-1); assert.equal(last.ranges.length,20);
  assert.deepEqual(last.current,{from:index.total-1,to:index.total});
  last.ranges.fill(0); assert.equal(index.window(index.textLength-10,index.textLength,-1).ranges[0],index.textLength-10);
  assert.equal(index.window(0,0,0).ranges.length,0);
  assert.throws(()=>index.at(index.total),/Invalid/); assert.throws(()=>index.window(0,index.textLength+1,0),/Invalid/);
  const reply={...base,requestId:1,kind:'result',...first}; assert.ok(parseScratchFindReply(reply));
  const {ranges,...header}=reply;assert.ok(ranges.byteLength+scratchUtf8Bytes(JSON.stringify(header))<=SCRATCH_FIND.resultBytes);
});
test('worker engine binds epochs generations and request IDs and replaces its index without rescanning windows', () => {
  const replies: ScratchFindReply[]=[];const receive=scratchFindEngine(r=>replies.push(r));
  receive(scan('aa aa aa','aa',1,3)); assert.equal(replies.length,1);
  assert.ok(replies[0]!.kind==='result'&&replies[0]!.total===3&&replies[0]!.index===1);
  receive({...base,kind:'window',requestId:2,from:6,to:8,index:-1});
  assert.ok(replies[1]!.kind==='result'&&replies[1]!.index===2);assert.ok(parseScratchFindReply(replies[1]));
  const n=replies.length;
  receive({...scan('secret','secret',2),session:'other'});receive({...scan('secret','secret',3),workerEpoch:2});receive(scan('old','old',1));
  assert.equal(replies.length,n);
  receive({...scan('new new','new',3),docGeneration:2,queryGeneration:2});
  assert.ok(replies.at(-1)!.kind==='result'&&(replies.at(-1) as {total:number}).total===2);
  const after=replies.length;receive({...base,kind:'window',requestId:4,from:0,to:8,index:0});assert.equal(replies.length,after);
  receive({...base,docGeneration:2,queryGeneration:2,kind:'window',requestId:5,from:0,to:7,index:2});
  assert.ok(replies.at(-1)!.kind==='result'&&(replies.at(-1) as {index:number}).index===0);
  receive({...scan('empty','not found',6),docGeneration:3,queryGeneration:3});
  assert.ok(replies.at(-1)!.kind==='result'&&(replies.at(-1) as {total:number}).total===0);
  assert.ok(parseScratchFindReply(replies.at(-1)));
  assert.throws(()=>receive({...scan('unsafe','x',7),apply:true}),/Invalid/);
  receive({...base,docGeneration:3,queryGeneration:3,kind:'window',requestId:8,from:0,to:1,index:0});assert.equal(replies.at(-1)!.kind,'error');
});

test('visible Find windows skip folded gaps with complete counts bounded unique ranges and closed validation',()=>{
  const index=new ScratchFindIndex('x'.repeat(20000),'x');
  const windows=[{from:0,to:10},{from:19000,to:19020}];
  const result=index.window(0,20000,19999,windows);
  assert.equal(result.total,20000);assert.equal(result.index,19999);
  assert.deepEqual(result.current,{from:19999,to:20000});assert.equal(result.ranges.length,60);
  assert.equal(result.ranges[20],19000);assert.equal(index.window(0,20000,0,[]).ranges.length,0);
  const crossing=new ScratchFindIndex('abcdef','abcdef').window(0,6,0,[{from:0,to:3},{from:3,to:6}]);
  assert.deepEqual([...crossing.ranges],[0,6],'A match crossing adjacent visible windows is emitted once');
  const replies:ScratchFindReply[]=[];const receive=scratchFindEngine(r=>replies.push(r));receive(scan('x'.repeat(20000),'x'));
  receive({...base,kind:'window',requestId:2,from:0,to:20000,index:19999,windows});
  assert.equal(replies.at(-1)!.kind,'result');assert.ok(parseScratchFindReply(replies.at(-1)));
  for(const invalid of [[{from:10,to:20},{from:0,to:10}],[{from:0,to:10},{from:9,to:11}],[{from:0,to:20001}],[{from:0,to:0}],[{from:0,to:1,extra:true}],Array.from({length:1001},(_,i)=>({from:i,to:i+1}))]){
    const errors:ScratchFindReply[]=[];const engine=scratchFindEngine(r=>errors.push(r));engine(scan('x'.repeat(20000),'x'));
    engine({...base,kind:'window',requestId:2,from:0,to:20000,index:0,windows:invalid});assert.equal(errors.at(-1)!.kind,'error');
  }
});
