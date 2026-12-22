/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { observeWslPresence } from '../../src/shared/wsl-environment.js';
import { nativeOptions,ownedSourceFixture } from './helpers/owned-source-fixture.js';
const native=observeWslPresence()==='native-linux'||process.platform==='darwin';
const options={...nativeOptions,skip:nativeOptions.skip||!native};
function environment(f:ReturnType<typeof ownedSourceFixture>){
 const env:Record<string,string>={};
 for(const [key,value] of Object.entries(f.env))if(value!==undefined)env[key]=value;
 env['NODE_OPTIONS']='';env['NODE_PATH']='';
 for(const key of ['INSRC_MODE','WSL_DISTRO_NAME','WSL_INTEROP'])delete env[key];
 return env;
}
function sentinel(f:ReturnType<typeof ownedSourceFixture>){
 const trace=join(f.root,'effect-imports'),preload=join(f.root,'entry-loads.mjs');
 const stores=['out/db/graph/store.js','out/db/lance/conn.js'].map(p=>pathToFileURL(resolve(p)).href);
 writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL===${JSON.stringify(pathToFileURL(resolve('out/cli/index.js')).href)}&&['ink','react','./app.js','./services/index.js'].includes(specifier))appendFileSync(${JSON.stringify(trace)},specifier);return next(specifier,ctx);},load(url,ctx,next){if(${JSON.stringify(stores)}.includes(url)){appendFileSync(${JSON.stringify(trace)},url);throw Error('STORE_IMPORT_SENTINEL');}return next(url,ctx);}});`);
 return {trace,preload,stores};
}

test('Native Linux and macOS direct CLI retain actual pipe TTY refusal without application imports',options,()=>{
 const f=ownedSourceFixture();try{
  const {trace,preload}=sentinel(f);
  const result=spawnSync(join(f.distribution,'bin/node'),['--import',preload,resolve('out/cli/index.js')],{env:environment(f),encoding:'utf8',timeout:15000});
  assert.equal(result.status,1,result.stderr);assert.equal(result.stdout,'');assert.equal(result.stderr,'insrc requires an interactive terminal (TTY).\n');assert.equal(existsSync(trace),false);
 }finally{f.clean();}
});

test('Native Linux and macOS actual MCP retain SDK stdio with private HOME no daemon and no store imports',options,async()=>{
 const f=ownedSourceFixture();try{
  const {trace,preload,stores}=sentinel(f);
  const transport=new StdioClientTransport({command:join(f.distribution,'bin/node'),args:['--import',preload,resolve('out/bin/insrc-mcp.js')],env:environment(f),stderr:'pipe'});
  let stderr='';transport.stderr?.on('data',data=>{stderr+=String(data);});
  const client=new Client({name:'native-s1-compatibility',version:'1'});
  try{await client.connect(transport);await client.ping();assert.ok((await client.listTools()).tools.some(tool=>tool.name==='insrc_schema'));}finally{await client.close();}
  assert.doesNotMatch(stderr,/fatal|WSL admission refused/);assert.equal(existsSync(trace),false);
  for(const path of ['daemon.sock','graph.lmdb','lance'])assert.equal(existsSync(join(f.home,'.insrc',path)),false,path);
  // The same observer must catch both real store modules before evaluation.
  for(const store of stores){
   const control=spawnSync(join(f.distribution,'bin/node'),['--import',preload,'--input-type=module','-e',`await import(${JSON.stringify(store)});`],{env:environment(f),encoding:'utf8',timeout:10000});
   assert.notEqual(control.status,0);assert.match(control.stderr,/STORE_IMPORT_SENTINEL/);
  }
  assert.equal(readFileSync(trace,'utf8'),stores.join(''));
 }finally{f.clean();}
});
