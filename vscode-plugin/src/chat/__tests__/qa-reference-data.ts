import assert from 'node:assert/strict';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaAnswer, QaRequestV1 as Request } from '../../../../src/shared/chat-qa.js';
import { maximumQaRequest } from './qa-widget-evidence.js';
export function maximumAlternativeRequest():Request{
 const r=structuredClone(maximumQaRequest()) as any;for(const q of r.questions)if(q.type==='multiple')q.feedback='alternative';
 let excess=Buffer.byteLength(JSON.stringify(r))-262144;for(const q of [...r.questions].reverse()){const cut=Math.min(q.prompt.length,excess);q.prompt=q.prompt.slice(0,q.prompt.length-cut);excess-=cut;}
 assert.equal(excess,0);assert.equal(Buffer.byteLength(QaRequestV1.canonical(r)),262144);return r;
}
export function answersAtBytes(request:Request,bytes:number):QaAnswer[]{
 const answers:QaAnswer[]=request.questions.map(q=>({questionId:q.id,value:q.type==='text'?{type:'text',text:'x'.repeat(8000)}:{type:'alternative',text:'x'.repeat(8000)}}));
 const first=answers[0]!;assert.ok(first.value.type==='text');const remaining=bytes-Buffer.byteLength(JSON.stringify(answers));assert.ok(remaining>=0&&first.value.text.length+remaining<=16384);(first.value as {text:string}).text+='x'.repeat(remaining);assert.equal(Buffer.byteLength(JSON.stringify(answers)),bytes);return answers;
}

