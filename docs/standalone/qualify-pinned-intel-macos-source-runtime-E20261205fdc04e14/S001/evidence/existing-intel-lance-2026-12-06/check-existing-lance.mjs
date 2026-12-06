import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const root=process.argv[2],require=createRequire(root+'/pre-source/package.json');
const names=['tree-sitter','lmdb','fs-ext','@lancedb/lancedb','@duckdb/node-api'];
for(const name of names)require(name);
console.log(JSON.stringify({node:process.versions.node,abi:process.versions.modules,executable:process.execPath,native:process.env.NAPI_RS_NATIVE_LIBRARY_PATH,loaded:names}));
const dir=fs.mkdtempSync(root+'/lance-recheck-'),{connect}=require('@lancedb/lancedb');
let conn,table;
try{
 conn=await connect(dir);
 table=await conn.createTable('vectors',[{id:1,vector:[1,0,0],text:'first'},{id:2,vector:[0,1,0],text:'second'}]);
 const [match]=await table.vectorSearch([1,0,0]).limit(1).toArray();assert.equal(Number(match.id),1);
 table.close();table=undefined;conn.close();conn=undefined;
 conn=await connect(dir);table=await conn.openTable('vectors');assert.equal(await table.countRows(),2);
 console.log('PASS: existing Intel binding loads all five modules and supports write, vector search, close and reopen');
}finally{table?.close();conn?.close();fs.rmSync(dir,{recursive:true,force:true});}
