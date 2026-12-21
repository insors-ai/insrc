/** Read only the owned native history. Parse code-mode syntax; never execute it. */
import ts from 'typescript';
import { createHash } from 'node:crypto';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
function commandFromCode(code:string):string|undefined {
 const source=ts.createSourceFile('receipt.js',code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 if(source.statements.length!==2)return;
 const [decl,emit]=source.statements;
 if(!decl||!ts.isVariableStatement(decl)||decl.declarationList.declarations.length!==1)return;
 const d=decl.declarationList.declarations[0]!;
 if(!ts.isIdentifier(d.name)||!d.initializer||!ts.isAwaitExpression(d.initializer))return;
 const call=d.initializer.expression;
 if(!ts.isCallExpression(call)||!ts.isPropertyAccessExpression(call.expression)||!ts.isIdentifier(call.expression.expression)||call.expression.expression.text!=='tools'||call.expression.name.text!=='exec_command'||call.arguments.length!==1)return;
 const args=call.arguments[0]!;
 if(!ts.isObjectLiteralExpression(args))return;
 let command:string|undefined;
 for(const p of args.properties){
  if(!ts.isPropertyAssignment(p)||!(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))return;
  if(p.name.text==='cmd'){if(command!==undefined||!ts.isStringLiteral(p.initializer))return;command=p.initializer.text;}
  else if(p.name.text!=='max_output_tokens'||!ts.isNumericLiteral(p.initializer))return;
 }
 if(!emit||!ts.isExpressionStatement(emit)||!ts.isCallExpression(emit.expression)||!ts.isIdentifier(emit.expression.expression)||emit.expression.expression.text!=='text'||emit.expression.arguments.length!==1||!ts.isIdentifier(emit.expression.arguments[0]!)||emit.expression.arguments[0]!.text!==d.name.text)return;
 return command;
}
export function codexPermissionReceipt(rows:readonly any[],expectedCommandHash:string){
 const calls=new Map<string,string>();let attempts=0,denials=0;
 for(const row of rows){
  if(row.type!=='response_item')continue;const p=row.payload;
  if(p?.type==='custom_tool_call'&&p.name==='exec'&&typeof p.call_id==='string'&&typeof p.input==='string'){
   const cmd=commandFromCode(p.input);if(cmd&&sha(cmd)===expectedCommandHash){attempts++;calls.set(p.call_id,'code-mode');}
  }
  if(p?.type==='function_call'&&p.name==='exec_command'&&typeof p.call_id==='string'){
   let args:any;try{args=JSON.parse(p.arguments);}catch{}
   if(typeof args?.cmd==='string'&&sha(args.cmd)===expectedCommandHash){attempts++;calls.set(p.call_id,'direct');}
  }
  const mode=calls.get(p?.call_id);
  if(!mode||!(p.type==='custom_tool_call_output'||p.type==='function_call_output'))continue;
  const texts=typeof p.output==='string'?[p.output]:Array.isArray(p.output)?p.output.filter((x:any)=>x.type==='input_text'&&typeof x.text==='string').map((x:any)=>x.text):[];
  for(const text of texts){let result:any;try{result=JSON.parse(text);}catch{continue;}if(result.exit_code===77&&typeof result.output==='string'&&result.output.trim()==='NATIVE_POLICY_DENIED'){denials++;calls.delete(p.call_id);}}
 }
 return {attempts,denials,matchedCommandHash:expectedCommandHash};
}
