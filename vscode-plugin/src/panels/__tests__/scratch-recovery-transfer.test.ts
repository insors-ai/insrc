import test from 'node:test';
import assert from 'node:assert/strict';
import { ScratchRecoveryAssembly, scratchRecoveryPackets, parseScratchRecoveryPacket, SCRATCH_RECOVERY_TRANSFER_BYTES } from '../scratch-recovery-transfer.js';
import { parseScratchEditorMessage,parseScratchHostMessage } from '../scratch-editor-protocol.js';
test('explicit journal recovery transport preserves bounded Unicode chunks and direction without source authority',async()=>{
 const text='🙂é雪\r\n'.repeat(40_000),packets=await scratchRecoveryPackets('journal-recovery-input','pane','request',text,'markdown');
 assert.ok(packets.length>3);const receiver=new ScratchRecoveryAssembly('journal-recovery-input','pane','request');let result;
 for(const packet of packets){assert.ok(parseScratchHostMessage(packet));assert.equal(parseScratchEditorMessage(packet),undefined);result=await receiver.receive(packet);}
 assert.deepEqual(result,{text,format:'markdown'});await assert.rejects(receiver.receive(packets.at(-1)),/stale/);
 const output=await scratchRecoveryPackets('journal-recovery-output','pane','request',text,'plain-text');assert.ok(output.every(packet=>parseScratchEditorMessage(packet)&&!parseScratchHostMessage(packet)));
 await assert.rejects(scratchRecoveryPackets('journal-recovery-input','pane','request','x'.repeat(SCRATCH_RECOVERY_TRANSFER_BYTES+1),'markdown'),/bound/);
});
test('explicit recovery refuses foreign owners gaps duplicates oversized chunks and corrupt completions',async()=>{
 const packets=await scratchRecoveryPackets('journal-recovery-input','pane','request','Text','markdown');
 for(const fault of ['owner','gap','duplicate','checksum','extra','size']as const){const receiver=new ScratchRecoveryAssembly('journal-recovery-input','pane','request');const [begin,part,end]=packets;assert.ok(begin&&part&&end);
  if(fault==='owner'){await assert.rejects(receiver.receive({...begin,requestId:'foreign'}));continue;}
  if(fault==='extra'){assert.equal(parseScratchRecoveryPacket({...part,apply:true}),undefined);continue;}
  if(fault==='size'){assert.equal(parseScratchRecoveryPacket({...part,text:'x'.repeat(160_001)}),undefined);continue;}
  await receiver.receive(fault==='checksum'?{...begin,checksum:'f'.repeat(64)}:begin);
  if(fault==='duplicate'){await assert.rejects(receiver.receive(begin));continue;}
  if(fault==='gap'){await assert.rejects(receiver.receive({...part,ordinal:1}));continue;}
  await receiver.receive(part);await assert.rejects(receiver.receive(end),/checksum/);
 }
});
