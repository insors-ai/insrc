import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QaRequestV1, QaOutcome } from '../chat-qa.js';
import { qaCanonicalJson, validateQaDraftAnswer } from '../chat-qa-validation.js';
import type { QaRequestV1 as Request, QaQuestion } from '../chat-qa.js';

const q = { id: 'q', title: 'Question', prompt: '?', required: true, type: 'boolean', feedback: 'none' } as const;
const req = (questions: readonly QaQuestion[] = [q]): Request => ({ version: 1, id: 'r', title: 'Group', questions });
const submitted = (answers: unknown[], omittedQuestionIds: string[] = []) => ({ kind: 'submitted', answers, omittedQuestionIds });

test('canonical JSON byte boundaries agree with native UTF-8 encoding for ASCII and Unicode', () => {
  const encoder = new TextEncoder();
  for (const text of ['ascii', '\u0000\n\t"\\', '\u007f', '\u0080\u07ff\u0800', '日本語 😀', 'é'.repeat(4096), 'x'.repeat(262130)]) {
    const input = { text }, expected = JSON.stringify(input), bytes = encoder.encode(expected).byteLength;
    const exact = qaCanonicalJson(input, false, bytes);
    assert.ok(exact.ok); assert.equal(exact.value, expected);
    const short = qaCanonicalJson(input, false, bytes - 1);
    assert.equal(short.ok, false);
    if (!short.ok) assert.equal(short.issues[0]?.code, 'size-limit');
  }
  assert.equal(qaCanonicalJson({ text: '\ud800' }).ok, false);
  assert.equal(qaCanonicalJson({ text: '\udc00' }).ok, false);
});

test('full required optional question and allowed feedback matrix validates schema drafts and outcomes', () => {
  let count = 0;
  for (const required of [true, false]) for (const type of ['boolean', 'single', 'multiple', 'text'] as const) {
    for (const feedback of type === 'text' ? [undefined] : ['none', 'comment', 'alternative'] as const) {
      const question = { id: 'q', title: 'Question', prompt: '?', required, type,
        ...(feedback === undefined ? {} : { feedback }),
        ...(type === 'single' || type === 'multiple' ? { options: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] } : {}),
        ...(type === 'multiple' ? { minSelections: 1, maxSelections: 1 } : {}) } as QaQuestion;
      const request = req([question]), label = `${required}/${type}/${feedback}`;
      assert.ok(QaRequestV1.validate(request).ok, label);
      assert.deepEqual(JSON.parse(QaRequestV1.canonical(request)), request, label);
      const value = type === 'boolean' ? { type, value: false } : type === 'single' ? { type, optionId: 'x' }
        : type === 'multiple' ? { type, optionIds: ['x'] } : { type, text: '  freeform 😀  ' };
      const answer = { questionId: 'q', value };
      assert.ok(validateQaDraftAnswer(question, answer).ok, label);
      assert.ok(QaOutcome.validate(request, submitted([answer])).ok, label);
      const commented = QaOutcome.validate(request, submitted([{ ...answer, comment: '  reason  ' }]));
      assert.equal(commented.ok, feedback === 'comment', label);
      const alternative = { questionId: 'q', value: { type: 'alternative', text: '  another 😀  ' } };
      const alternate = QaOutcome.validate(request, submitted([alternative]));
      assert.equal(alternate.ok, feedback === 'alternative', label);
      if (alternate.ok && alternate.value.kind === 'submitted') assert.deepEqual(alternate.value.answers, [alternative]);
      assert.equal(QaOutcome.validate(request, submitted([{ ...alternative, comment: 'both' }])).ok, false, label);
      assert.equal(QaOutcome.validate(request, submitted([{ ...alternative, value: { type: 'alternative', text: ' ' } }])).ok, false, label);
      const omitted = QaOutcome.validate(request, submitted([]));
      assert.equal(omitted.ok, !required, label);
      if (omitted.ok && omitted.value.kind === 'submitted') assert.deepEqual(omitted.value.omittedQuestionIds, ['q']);
      // Optional never means that a supplied invalid answer can be silently discarded.
      assert.equal(QaOutcome.validate(request, submitted([{ questionId: 'q', value: { type: 'single', optionId: 'unknown' } }])).ok, false, label);
      if (type === 'multiple' || type === 'text') {
        const empty = { questionId: 'q', value: type === 'multiple' ? { type, optionIds: [] } : { type, text: ' ' } };
        assert.ok(validateQaDraftAnswer(question, empty).ok, label);
        const result = QaOutcome.validate(request, submitted([empty]));
        assert.equal(result.ok, !required, label);
        if (result.ok && result.value.kind === 'submitted') assert.deepEqual(result.value.omittedQuestionIds, ['q']);
      }
      if (type === 'multiple') {
        assert.equal(QaOutcome.validate(request, submitted([{ questionId: 'q', value: { type, optionIds: ['x', 'y'] } }])).ok, false, label);
      }
      count++;
    }
  }
  assert.equal(count, 20);
});

test('request semantics reject ambiguous identities bounds and malformed Unicode', () => {
  assert.ok(QaRequestV1.validate(req()).ok);
  assert.equal(QaRequestV1.validate({...req(),unknown:undefined}).ok,false);
  for (const input of [req([q,q]), req([{ ...q, prompt: '\ud800' }]), req([{ ...q, prompt: 'é'.repeat(4097) }]),
    req([{ ...q, type: 'multiple', options: [{ id:'x',label:'X' }], minSelections:0,maxSelections:1 }]),
    req([{ ...q, type: 'single', options: [{ id:'x',label:'X' },{ id:'x',label:'Again' }] }])]) assert.equal(QaRequestV1.validate(input).ok, false);
  assert.ok(QaRequestV1.validate(req([{ ...q, prompt:'é'.repeat(4096) }])).ok);
  for(const prompt of ['x'.repeat(8193),'é'.repeat(4097)]){
    const result=QaRequestV1.validate(req([{...q,prompt}]));assert.equal(result.ok,false);
    if(!result.ok)assert.ok(result.issues.some(i=>i.code==='size-limit'));
  }
  assert.ok(QaRequestV1.validate(req([{ ...q,title:'😀'.repeat(256) }])).ok);
  assert.equal(QaRequestV1.validate(req([{ ...q,title:'😀'.repeat(257) }])).ok,false);
  const large=req(Array.from({length:32},(_,i)=>({...q,id:'q'+i,prompt:'x'.repeat(8192)})));
  assert.equal(QaRequestV1.validate(large).ok,false);
  const exact={...req(Array.from({length:31},(_,i)=>({...q,id:'q'+i,prompt:'x'.repeat(8192)}))),description:''};
  exact.description='x'.repeat(262144-new TextEncoder().encode(JSON.stringify(exact)).length);
  assert.ok(exact.description.length<=8192);assert.ok(QaRequestV1.validate(exact).ok);
  assert.equal(QaRequestV1.validate({...exact,description:exact.description+'x'}).ok,false);
  const cycle: Record<string,unknown>={};cycle['x']=cycle;assert.equal(QaRequestV1.validate(cycle).ok,false);
  let invoked=false;const getter={get version(){invoked=true;return 1;}};assert.equal(QaRequestV1.validate(getter).ok,false);assert.equal(invoked,false);
});

test('group outcomes validate false alternatives comments and optional omissions', () => {
  const questions: QaQuestion[]=[q,{...q,id:'s',type:'single',feedback:'alternative',options:[{id:'x',label:'X'}]},
    {...q,id:'m',type:'multiple',options:[{id:'x',label:'X'},{id:'y',label:'Y'}],minSelections:1,maxSelections:2,feedback:'comment'},
    {id:'t',title:'Text',prompt:'?',required:false,type:'text'}];
  const answers=[{questionId:'q',value:{type:'boolean',value:false}}, {questionId:'s',value:{type:'alternative',text:'Another'}},
    {questionId:'m',value:{type:'multiple',optionIds:['y','x']},comment:'Explanation'}];
  const result=QaOutcome.validate(req(questions),submitted(answers));assert.ok(result.ok);
  if(result.ok&&result.value.kind==='submitted'){assert.deepEqual(result.value.omittedQuestionIds,['t']);assert.deepEqual(result.value.answers[2]?.value,{type:'multiple',optionIds:['x','y']});}
  for(const bad of [submitted([]),submitted([...answers,answers[0]]),submitted(answers,['q']),
    submitted([{...answers[0],value:{type:'boolean',value:true},comment:'Forbidden'},...answers.slice(1)]),
    submitted([...answers,{questionId:'t',value:{type:'single',optionId:'x'}}]),
    submitted([answers[0],{questionId:'s',value:{type:'alternative',text:' '}},answers[2]]),
    submitted([answers[0],answers[1],{questionId:'m',value:{type:'multiple',optionIds:['unknown']}}])])assert.equal(QaOutcome.validate(req(questions),bad).ok,false);
  for(const kind of ['rejected','cancelled']){assert.ok(QaOutcome.validate(req(),{kind}).ok);assert.equal(QaOutcome.validate(req(),{kind,answers:[]}).ok,false);}
  const textRequest=req([{id:'t',title:'Text',prompt:'?',required:true,type:'text'}]);
  assert.ok(QaOutcome.validate(textRequest,submitted([{questionId:'t',value:{type:'text',text:'é'.repeat(8192)}}])).ok);
  assert.equal(QaOutcome.validate(textRequest,submitted([{questionId:'t',value:{type:'text',text:'é'.repeat(8193)}}])).ok,false);
  for(const text of ['x'.repeat(16385),'é'.repeat(8193)]){
    for(const result of [QaOutcome.validate(textRequest,submitted([{questionId:'t',value:{type:'text',text}}])),
      QaOutcome.validate(req([{...q,feedback:'comment'}]),submitted([{questionId:'q',value:{type:'boolean',value:false},comment:text}])),
      QaOutcome.validate(req(),{kind:'rejected',feedback:text}),QaOutcome.validate(req(),{kind:'cancelled',feedback:text})]){
      assert.equal(result.ok,false);if(!result.ok)assert.ok(result.issues.some(i=>i.code==='size-limit'));
    }
  }
  assert.ok(validateQaDraftAnswer(questions[2]!,{questionId:'m',value:{type:'multiple',optionIds:[]}}).ok);
  assert.ok(QaOutcome.validate(req([{...q,required:false}]),submitted([])).ok);
  const manyText=req(Array.from({length:16},(_,i)=>({id:'q'+i,title:'Text',prompt:'?',required:true,type:'text' as const})));
  const exactAnswers=Array.from({length:16},(_,i)=>({questionId:'q'+i,value:{type:'text',text:i<15?'x'.repeat(16384):''}}));
  const last=exactAnswers[15]!;last.value.text='x'.repeat(262144-new TextEncoder().encode(JSON.stringify(submitted(exactAnswers))).length);
  assert.ok(last.value.text.length>0&&last.value.text.length<=16384);assert.ok(QaOutcome.validate(manyText,submitted(exactAnswers)).ok);
  last.value.text+='x';assert.equal(QaOutcome.validate(manyText,submitted(exactAnswers)).ok,false);
});

test('canonical JSON preserves source text and produces deterministic ordering', () => {
  const input=req([{...q,prompt:'  e\u0301\r\n😀  '}]);
  const shuffled={questions:input.questions,title:input.title,id:input.id,version:1};
  const encoded=QaRequestV1.canonical(input);assert.equal(encoded,QaRequestV1.canonical(shuffled as Request));
  assert.deepEqual(JSON.parse(encoded),input);assert.equal(JSON.parse(encoded).questions[0].prompt,input.questions[0]?.prompt);
  assert.equal(qaCanonicalJson({value:NaN}).ok,false);assert.equal(qaCanonicalJson([,1]).ok,false);
  assert.throws(()=>QaRequestV1.canonical({...input,version:2} as unknown as Request));
});
