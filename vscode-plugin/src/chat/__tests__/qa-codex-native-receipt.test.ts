import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { codexPermissionReceipt } from './qa-codex-native-receipt.js';
const cmd='python3 diagnostic',hash=createHash('sha256').update(cmd).digest('hex');
const call={type:'response_item',payload:{type:'custom_tool_call',name:'exec',call_id:'owned',input:'const result = await tools.exec_command({cmd:'+JSON.stringify(cmd)+',max_output_tokens:1000});text(result);'}};
const output={type:'response_item',payload:{type:'custom_tool_call_output',call_id:'owned',output:[{type:'input_text',text:JSON.stringify({exit_code:77,output:'NATIVE_POLICY_DENIED\n'})}]}};
test('Codex native permission proof requires exact static command and paired native result',()=>{
 assert.deepEqual(codexPermissionReceipt([call,output],hash),{attempts:1,denials:1,matchedCommandHash:hash});
 for(const bad of [[],[output],[call], [call,{...output,payload:{...output.payload,call_id:'other'}}],[call,{...output,payload:{...output.payload,output:[{type:'input_text',text:JSON.stringify({exit_code:1,output:'NATIVE_POLICY_DENIED'})}]}}]])assert.equal(codexPermissionReceipt(bad,hash).denials,0);
});
test('Codex permission receipt rejects fabricated text dynamic commands and extra code',()=>{
 for(const code of ['text({exit_code:77,output:"NATIVE_POLICY_DENIED"});',call.payload.input+'text("fake");',call.payload.input.replace(JSON.stringify(cmd),'getCommand()'),call.payload.input.replace('text(result)','text({exit_code:77,output:"NATIVE_POLICY_DENIED"})')])assert.equal(codexPermissionReceipt([{...call,payload:{...call.payload,input:code}},output],hash).denials,0);
 assert.equal(codexPermissionReceipt([call,output],createHash('sha256').update('other').digest('hex')).denials,0);
});
