import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { qaRecoveryUiSource, QA_RECOVERY_STYLE } from '../qa-recovery-ui.js';
import { QaTestDocument, walk, text } from './qa-widget-dom-fixture.js';
import { qaPending, qaResolved } from './qa-session-fixture.js';
import { parseQaRecoverAction, parseQaRecoveryTextAction, parseQaTransferAction, parseQaTransferQuery, QA_RECOVERY_TEXT_BYTES } from '../qa-recovery-protocol.js';

test('recovery controls preserve readonly answers composer drafts and actionable errors', () => {
  const document = new QaTestDocument(), record = qaResolved(), before = structuredClone(record), target = { ...record.identity, viewGeneration: 4 };
  const posted: any[] = [], composer = { text: 'unsent composer', attachments: ['kept.pdf'] }, buffers = { text: 'unsaved local alternative', feedback: 'unbound feedback' };
  const clocks=new Map<number,()=>void>();let clockId=0;
  const factory = new Function('crypto','setTimeout','clearTimeout', 'return (' + qaRecoveryUiSource() + ')')({ randomUUID },(fn:()=>void)=>{clocks.set(++clockId,fn);return clockId;},(id:number)=>clocks.delete(id));
  const ui = factory(document, document.root, { target, record, editable: false, saveState: 'saved', issues: [] }, (m: unknown) => posted.push(m), { snapshot: () => JSON.stringify({ composer, buffers, record }), current: () => true, preview: (seq: number) => 'Queued text ' + seq });
  const button = (label: string) => { const found = walk(document.root).find(n => n.tagName === 'BUTTON' && n.attrs['aria-label'] === label); assert.ok(found, label); return found; };
  const state = (publication: number, epoch = 'A') => ({ type: 'qa-recovery-state', target, publication, expectedRevision: record.revision, expectedAttemptId: 'attempt', recovery: { status: 'failed', recoveryId: 'restart-' + epoch, controlEpoch: epoch, actions: ['check-status','stop-and-recover','skip-delivery','recover-new-chat'], message: 'External work is unconfirmed; your text is retained.' } });
  try {
    ui.receive(state(10)); button('Stop and recover').click();
    assert.equal(posted.length, 0, 'opening confirmation has no effect');
    ui.receive(state(11, 'B')); assert.equal(walk(document.root).find(n => n.attrs['role'] === 'alertdialog')!.hidden, true, 'new native operation invalidates the old confirmation');
    ui.receive(state(10)); assert.match(text(document.root), /unconfirmed/); button('Stop and recover').click(); button('Confirm Stop and recover').click();
    const stop = posted.at(-1); assert.deepEqual(stop.expectedRecovery, { recoveryId: 'restart-B', controlEpoch: 'B' }); assert.ok(parseQaRecoverAction(stop));
    for(const callback of [...clocks.values()])callback();
    assert.equal(button('Skip delivery').disabled,true,'timeout cannot enable another unconfirmed mutation');assert.equal(button('Check recovery status').disabled,false);assert.equal(button('Recover in a new chat').disabled,false);
    ui.receive(state(12, 'B'));
    button('Skip delivery').click();ui.receive({...state(13,'B'),recovery:{...state(13,'B').recovery,actions:['check-status','recover-new-chat']}});assert.equal(walk(document.root).find(n=>n.attrs['role']==='alertdialog')!.hidden,true,'changed capability set invalidates confirmation at unchanged epoch');assert.equal(document.activeElement,button('Recover in a new chat'));
    ui.receive(state(14,'B'));
    button('Skip delivery').click(); button('Cancel recovery action').click(); assert.equal(posted.length, 1, 'cancel has no effect');
    button('Copy recovery text').click(); const copy = posted.at(-1); assert.ok(parseQaRecoveryTextAction(copy)); assert.match(copy.text, /unsaved local alternative/); assert.match(copy.text, /unsent composer/); assert.match(copy.text, /kept.pdf/);
    const recoveryCopy = walk(document.root).find(n => n.tagName === 'TEXTAREA')!; assert.equal(recoveryCopy.value, copy.text); assert.equal(recoveryCopy.hidden, false);
    for(const callback of [...clocks.values()])callback();assert.match(text(document.root),/Text preservation is unconfirmed/);
    ui.receive({type:'qa-preserve-text-state',target,operationId:'old-copy',message:'Wrong completion'});assert.doesNotMatch(text(document.root),/Wrong completion/);
    ui.receive({ type: 'qa-preserve-text-state', target, operationId: copy.operationId, status: 'unavailable', message: 'Clipboard unavailable. Select the retained copy.' }); assert.match(text(document.root), /Clipboard unavailable/); assert.equal(recoveryCopy.value, copy.text);
    button('Recover in a new chat').click(); assert.ok(parseQaTransferQuery(posted.at(-1))); assert.equal(posted.at(-1).type, 'qa-transfer-query');
    ui.receive({ type: 'qa-transfer-state', target, publication: 13, recoveryId: 'selection', stage: 'selecting', message: 'Select explicitly', candidates: [{ seq: 1, hash: 'a'.repeat(64) }, { seq: 2, hash: 'b'.repeat(64) }] });
    const check = walk(document.root).find(n => n.attrs['aria-label'] === 'Move queued message 2')!; assert.equal(check.checked, false); check.click();
    button('Create independent chat with selected messages').click(); assert.equal(posted.at(-1).type, 'qa-transfer-query'); button('Confirm transfer').click();
    const transfer = posted.at(-1); assert.ok(parseQaTransferAction(transfer)); assert.deepEqual(transfer.selected, [{ seq: 2, hash: 'b'.repeat(64) }]);
    assert.deepEqual(record, before); assert.deepEqual(composer, { text: 'unsent composer', attachments: ['kept.pdf'] }); assert.equal(buffers.text, 'unsaved local alternative');
    ui.receive({ ...state(14), target: { ...target, viewGeneration: 3 }, recovery: { actions: [], status: 'available', message: 'stale' } }); assert.doesNotMatch(text(document.root), /stale/);
    assert.match(QA_RECOVERY_STYLE, /--vscode-focusBorder/); assert.match(QA_RECOVERY_STYLE, /--vscode-icon-foreground/);
    for (const b of walk(document.root).filter(n => n.tagName === 'BUTTON')) { assert.ok(b.attrs['aria-label']); assert.ok(b.attrs['title']); assert.equal(b.textContent, '', 'buttons are icon-only'); }
  } finally { ui.dispose(); }
  const sourceTarget={repoKey:target.repoKey,sessionId:target.sessionId,viewGeneration:target.viewGeneration};
  assert.equal(parseQaRecoveryTextAction({ type: 'qa-preserve-text', target:sourceTarget, operationId: 'x', kind: 'export', text: 'x', path: '/forged' }), undefined);
  assert.equal(parseQaTransferQuery({ type: 'qa-transfer-query', target:sourceTarget, grant: true }), undefined);
  const nativeText={type:'qa-preserve-text',target:sourceTarget,operationId:'bound',kind:'copy'};
  assert.ok(parseQaRecoveryTextAction({...nativeText,text:'\u0000'.repeat(QA_RECOVERY_TEXT_BYTES)}),'JSON escapes must preserve the exact UTF8 budget');
  assert.equal(parseQaRecoveryTextAction({...nativeText,text:'é'.repeat(QA_RECOVERY_TEXT_BYTES/2+1)}),undefined,'UTF8 bytes, not UTF16 length');
  assert.equal(parseQaTransferQuery({type:'qa-transfer-query',target:sourceTarget,recoveryId:'x',afterCursor:0}),undefined);
  assert.equal(qaPending().terminal, undefined);
});
