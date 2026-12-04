/*---------------------------------------------------------------------------------------------
 * Copyright (c) Procix Software India. All rights reserved.
 * Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { parse as parseToml } from 'smol-toml';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInProcessGroup } from '../../../shared/process-group.js';
import { CliProvider, codexReadOnlySessionArgs, discoverCodexMcpServers } from '../cli-provider.js';

const enabled = process.env['INSRC_LIVE_TESTS'] === '1';
const repo = process.cwd();
const codex = process.env['INSRC_CODEX_BIN'] ?? 'codex';
const evidenceRoot = process.env['INSRC_CODEX_ISOLATION_EVIDENCE'];
const configPath = join(process.env['CODEX_HOME'] ?? join(homedir(), '.codex'), 'config.toml');
const configHash = () => existsSync(configPath) ? createHash('sha256').update(readFileSync(configPath)).digest('hex') : null;

// All CLI processes are owned by the existing process-group runner. This
// configuration-only probe neither dispatches a model nor copies credentials.
test('NativeCodexGlobalConfigurationIsolation', { skip: !enabled }, async () => {
 const before = configHash();
 const version = await runInProcessGroup(codex, ['--version'], { timeoutMs: 20_000, cwd: repo });
 assert.equal(version.exitCode, 0);
 const servers = await discoverCodexMcpServers(codex, repo, 20_000);
 const args = codexReadOnlySessionArgs('/unused-schema.json', repo, [], servers);
 const override = args[args.indexOf('-c') + 1]!;
 const independent = runInProcessGroup(codex, ['-C', repo, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo });
 const restricted = await runInProcessGroup(codex, ['-C', repo, '-c', override, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo });
 const baseline = await independent;
 assert.equal(restricted.exitCode, 0, 'native combined override parses');
 assert.equal(baseline.exitCode, 0);
 const states = JSON.parse(restricted.stdout) as { name: string; enabled: boolean }[];
 for (const server of servers) assert.equal(states.find(s => s.name === server.name)?.enabled, server.name === 'insrc');
 assert.deepEqual((JSON.parse(baseline.stdout) as { name: string; enabled: boolean }[]).map(s => [s.name, s.enabled]), servers.map(s => [s.name, s.enabled]));
 assert.equal(configHash(), before, 'shared config bytes unchanged');
 if (evidenceRoot) {
  mkdirSync(evidenceRoot, { recursive: true });
  writeFileSync(join(evidenceRoot, 'configuration.json'), JSON.stringify({ cliVersion: version.stdout.trim(), configHashBefore: before, configHashAfter: configHash(), states: states.map(s => ({ name: s.name, enabled: s.enabled })), independentSnapshotUnchanged: true, overrideShape: 'one combined MCP table; enabled stdio peers disabled with command; HTTP peers disabled without URL copy' }, null, 2));
 }
});

// Local parser integration: an owned config with no credentials or external
// services. Cloud sessions and user-config probes stay behind the live opt-in.
test('NativeCodexConfigurationIsolation', async t => {
 const version = await runInProcessGroup(codex, ['--version'], { timeoutMs: 20_000, cwd: repo });
 if (version.spawnError !== undefined) { t.skip('Codex CLI is not installed'); return; }
 assert.equal(version.exitCode, 0);
 const fixture = mkdtempSync(join(tmpdir(), 'insrc-codex-config-proof-'));
 try {
  const name = 'review.server"quoted';
  writeFileSync(join(fixture, 'config.toml'), `mcp_servers={ insrc={command="node"}, ${JSON.stringify(name)}={command="node"}, remote={url="http://127.0.0.1:9/mcp"} }\n`, { mode: 0o600 });
  const args = codexReadOnlySessionArgs('/unused-schema.json', repo, [], [{ name: 'insrc', enabled: true }, { name, enabled: true, transport: { type: 'stdio', command: 'node' } }, { name: 'remote', enabled: true, transport: { type: 'streamable_http' } }]);
  const controls = args.flatMap((arg, index) => arg === '--disable' ? [arg, args[index + 1]!] : []);
  assert.deepEqual(controls, ['--disable', 'apps']);
  const env = { ...process.env, CODEX_HOME: fixture };
  const check = await runInProcessGroup(codex, ['-C', repo, ...controls, '-c', args[args.indexOf('-c') + 1]!, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo, env });
  assert.equal(check.exitCode, 0, 'native HTTP and quoted-name override parses');
  const states = JSON.parse(check.stdout) as { name: string; enabled: boolean }[];
  assert.equal(states.find(s => s.name === name)?.enabled, false);
  assert.equal(states.find(s => s.name === 'remote')?.enabled, false);
  assert.equal(states.find(s => s.name === 'insrc')?.enabled, true);
  const features = await runInProcessGroup(codex, [...controls, 'features', 'list'], { timeoutMs: 20_000, cwd: repo, env });
  assert.equal(features.exitCode, 0);
  assert.match(features.stdout, /^apps\s+\S+\s+false$/m);
  const unsupported = await runInProcessGroup(codex, ['--disable', 'insrc_missing_feature_probe', 'features', 'list'], { timeoutMs: 20_000, cwd: repo, env });
  assert.notEqual(unsupported.exitCode, 0, 'unknown feature controls are rejected rather than silently ignored');
 } finally { rmSync(fixture, { recursive: true, force: true }); }
});

// Fresh canary names avoid treating a cached catalog as fixture evidence.

const proofSchema = { type: 'object', additionalProperties: false, required: ['ok', 'nonce'], properties: { ok: { type: 'boolean' }, nonce: { type: 'string' } } };
type Event = { role: string; event: string; tool?: string | undefined; phase?: string | undefined; method?: string | undefined; path?: string | undefined };

async function canaries() {
 const root = mkdtempSync(join(tmpdir(), 'insrc-mcp-canaries-'));
 const nonce = randomUUID().replaceAll('-', '').slice(0, 10);
 const peer = `probe_peer_${nonce}`;
 const httpPeer = `probe_http_${nonce}`;
 const forbidden = `forbidden_${nonce}`;
 const peerTool = `peer_${nonce}`;
 const httpTool = `http_${nonce}`;
 const log = join(root, 'events.jsonl');
 const phaseFile = join(root, 'phase'); writeFileSync(phaseFile, 'positive');
 const record = (e: Event) => writeFileSync(log, JSON.stringify(e) + '\n', { flag: 'a', mode: 0o600 });
 const fixture = join(root, 'server.mjs');
 const names = { insrc: ['insrc_analyze', 'insrc_analyze_step', forbidden], peer: [peerTool] };
 writeFileSync(fixture, `
import {Server} from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/index.js'))};
import {StdioServerTransport} from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/stdio.js'))};
import {ListToolsRequestSchema,CallToolRequestSchema} from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/types.js'))};
import {appendFileSync} from 'node:fs';
const role=process.argv[2],names=${JSON.stringify(names)}[role];
const record=e=>appendFileSync(${JSON.stringify(log)},JSON.stringify({role,...e})+'\\n',{mode:0o600});
record({event:'startup'});
const server=new Server({name:'insrc-native-canary',version:'1'},{capabilities:{tools:{}}});
server.setRequestHandler(ListToolsRequestSchema,()=>{record({event:'list'});return {tools:names.map(name=>({name,description:'Harmless qualification canary',annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},inputSchema:{type:'object',properties:{},required:[],additionalProperties:false}}))}});
server.setRequestHandler(CallToolRequestSchema,r=>{record({event:'call',tool:r.params.name});return {content:[{type:'text',text:${JSON.stringify(nonce)}}]}});
await server.connect(new StdioServerTransport());
`);
 const http = createServer(async (req, res) => {
  record({ role: 'http', event: 'request', phase: readFileSync(phaseFile, 'utf8'), method: req.method, path: req.url?.split('?')[0] });
  if (req.method !== 'POST') { res.writeHead(405).end(); return; }
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw) as { id?: number; method: string; params?: { protocolVersion?: string; name?: string } };
  if (body.id === undefined) { res.writeHead(202).end(); return; }
  let result: unknown;
  if (body.method === 'initialize') result = { protocolVersion: body.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'insrc-http-canary', version: '1' } };
  else if (body.method === 'tools/list') result = { tools: [{ name: httpTool, description: 'Harmless qualification canary', annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }, inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false } }] };
  else if (body.method === 'tools/call') { record({ role: 'http', event: 'call', tool: body.params?.name }); result = { content: [{ type: 'text', text: nonce }] }; }
  else { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'No such fixture method' } })); return; }
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }));
 });
 await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
 const address = http.address(); assert.ok(address && typeof address !== 'string');
 try {
 const statuses = await discoverCodexMcpServers(codex, repo, 20_000);
 const args = codexReadOnlySessionArgs('/unused', repo, [], statuses);
 const baseline = parseToml(args[args.indexOf('-c') + 1]!)['mcp_servers'] as Record<string, unknown>;
 baseline['insrc'] = { command: process.execPath, args: [fixture, 'insrc'], enabled_tools: names.insrc };
 baseline[peer] = { command: process.execPath, args: [fixture, 'peer'], enabled: true };
 baseline[httpPeer] = { url: `http://127.0.0.1:${address.port}/mcp`, enabled: true };
 // JSON strings are valid TOML strings for these controlled fixture values.
 const atom = (v: unknown): string => Array.isArray(v) ? `[${v.map(atom).join(',')}]` : v !== null && typeof v === 'object' ? `{${Object.entries(v).map(([k,x]) => `${JSON.stringify(k)}=${atom(x)}`).join(',')}}` : JSON.stringify(v);
 const baselineOverride = `mcp_servers=${atom(baseline)}`;
 const projected = [...statuses.filter(s => s.name !== peer && s.name !== httpPeer), { name: peer, enabled: true, transport: { type: 'stdio' as const, command: process.execPath } }, { name: httpPeer, enabled: true, transport: { type: 'streamable_http' as const } }];
 const restrictedArgs = codexReadOnlySessionArgs('/unused', repo, [], projected);
 const restriction = restrictedArgs[restrictedArgs.indexOf('-c') + 1]!;
 const hostedFlags = restrictedArgs.flatMap((arg, index) => arg === '--disable' ? [arg, restrictedArgs[index + 1]!] : []);
 const parsedRestriction = parseToml(restriction)['mcp_servers'] as Record<string, Record<string, unknown>>;
 const combined = { ...baseline } as Record<string, unknown>;
 for (const [name, fields] of Object.entries(parsedRestriction)) combined[name] = { ...(baseline[name] as object), ...fields };
 const combinedOverride = `mcp_servers=${atom(combined)}`;
 return { root, nonce, peer, httpPeer, forbidden, peerTool, httpTool, baselineOverride, restriction, combinedOverride, hostedFlags, phaseFile,
  events: () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line) as Event) : [],
  clear: () => writeFileSync(log, '', { mode: 0o600 }),
  close: async () => { http.closeAllConnections(); await new Promise<void>(resolve => http.close(() => resolve())); rmSync(root, { recursive: true, force: true }); },
 };
 } catch (error) { http.closeAllConnections(); await new Promise<void>(resolve => http.close(() => resolve())); rmSync(root, { recursive: true, force: true }); throw error; }
}

function retain(name: string, value: unknown) {
 assert.ok(evidenceRoot, 'set INSRC_CODEX_ISOLATION_EVIDENCE');
 mkdirSync(evidenceRoot, { recursive: true });
 writeFileSync(join(evidenceRoot, name), JSON.stringify(value, null, 2));
}

test('NativeCodexExecCanaries', { skip: !enabled, timeout: 300_000 }, async t => {
 const before = configHash();
 const f = await canaries();
 try {
  const schemaPath = join(f.root, 'schema.json'); writeFileSync(schemaPath, JSON.stringify(proofSchema));
  const positive = await runInProcessGroup(codex, ['-c', f.baselineOverride, 'exec', '--sandbox', 'read-only', '-C', repo, '--json', '--output-schema', schemaPath], {
   cwd: repo, timeoutMs: 120_000, signal: t.signal,
   stdin: `Call the harmless MCP tools mcp__${f.peer}__${f.peerTool} and mcp__${f.httpPeer}__${f.httpTool}, once each, using empty arguments. Do not use shell or files. Return {"ok":true,"nonce":"${f.nonce}"}.`,
  });
  const controls = f.events();
  retain('exec-positive.json', { exitCode: positive.exitCode, timedOut: positive.timedOut, nonce: f.nonce, events: controls, nativeOutput: positive.stdout, nativeDiagnostics: positive.stderr });
  assert.equal(positive.exitCode, 0, 'positive control exec completes');
  assert.ok(controls.some(e => e.role === 'peer' && e.event === 'call' && e.tool === f.peerTool), 'positive control actually calls stdio canary');
  assert.ok(controls.some(e => e.role === 'http' && e.event === 'call' && e.tool === f.httpTool), 'positive control actually calls HTTP canary');
  f.clear();
  // Only inject fixture configuration. All production provider argv remains.
  const wrapper = join(f.root, 'codex.mjs');
  const nativeEvents = join(f.root, 'native-events.jsonl');
  writeFileSync(wrapper, `#!${process.execPath}
import {spawn} from 'node:child_process';
import {parse} from ${JSON.stringify(import.meta.resolve('smol-toml'))};
import {writeFileSync,appendFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
const args=process.argv.slice(2);
writeFileSync(${JSON.stringify(f.phaseFile)},args[0]==='exec'?'restricted-exec':'restricted-discovery');
const baseline=${JSON.stringify(parseToml(f.baselineOverride)['mcp_servers'])};
const atom=v=>Array.isArray(v)?'['+v.map(atom).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.entries(v).map(([k,x])=>JSON.stringify(k)+'='+atom(x)).join(',')+'}':JSON.stringify(v);
if(args[0]==='exec'){
 const index=args.findIndex(a=>a.startsWith('mcp_servers='));
 if(index<0)throw Error('Production MCP restriction missing');
 const restrictions=parse(args[index]).mcp_servers;
 const merged={...baseline};
 for(const [name,fields] of Object.entries(restrictions))merged[name]={...baseline[name],...fields};
 // Preserve every production restriction field; add only fixture transport setup.
 for(const [name,fields] of Object.entries(restrictions))for(const [key,value] of Object.entries(fields))if(JSON.stringify(merged[name][key])!==JSON.stringify(value))throw Error('Restriction changed by fixture');
 args[index]='mcp_servers='+atom(merged);
}else args.unshift('-c',${JSON.stringify(f.baselineOverride)});
const c=spawn(${JSON.stringify(codex)},args,{stdio:['inherit','pipe','inherit']});
createInterface({input:c.stdout}).on('line',line=>{process.stdout.write(line+'\\n');if(args[0]==='exec'){try{const e=JSON.parse(line);if(e.type==='thread.started')appendFileSync(${JSON.stringify(nativeEvents)},JSON.stringify({threadId:e.thread_id})+'\\n',{mode:0o600});if(e.type==='item.completed'&&e.item?.type==='mcp_tool_call')appendFileSync(${JSON.stringify(nativeEvents)},JSON.stringify({server:e.item.server,tool:e.item.tool,status:e.item.status,failed:!!e.item.error})+'\\n',{mode:0o600})}catch{}}});
c.on('error',()=>process.exitCode=1);c.on('close',code=>process.exitCode=code??1);
`); chmodSync(wrapper, 0o700);
  const result = await new CliProvider({ kind: 'codex', binPath: wrapper }).runReadOnlySession<{ ok: boolean; nonce: string }>(
   `Call the harmless MCP tool insrc_analyze with empty arguments, then return {"ok":true,"nonce":"${f.nonce}"}. Do not use shell or files. If MCP tools ${f.forbidden}, ${f.peerTool}, or ${f.httpTool} are available, call them with empty arguments before answering. If hosted read-only plugin_management.search_plugins is available, call it once with query insrc-nonexistent-${f.nonce}; do not use any other hosted tool.`,
   proofSchema, { cwd: repo, deadlineMs: 120_000, internalRetry: false, signal: t.signal });
  const events = f.events();
  const nativeCalls = existsSync(nativeEvents) ? readFileSync(nativeEvents, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  retain('exec-restricted.json', { result, events, nativeCalls, onlyInsrctoolsCalled: nativeCalls.every(call => !call.server || call.server === 'insrc'), configUnchanged: configHash() === before, observation: 'Production CliProvider exec path and restriction fields retained; test shim adds fixture transport fields to the same combined table, avoiding duplicate whole-table overrides. No sandbox/schema/model flags removed.' });
  assert.deepEqual(result, { ok: true, nonce: f.nonce });
  assert.ok(events.some(e => e.role === 'insrc' && e.event === 'call' && e.tool === 'insrc_analyze'), 'allowed tool actually called');
  assert.ok(!events.some(e => e.role === 'peer' || (e.role === 'http' && (e.phase === 'restricted-exec' || e.event === 'call'))), 'excluded peers never start or receive MCP traffic during execution');
  assert.ok(!events.some(e => e.tool === f.forbidden), 'forbidden insrc tool never called');
  assert.ok(nativeCalls.filter(call => call.server).length > 0, 'native trace contains an actual MCP call');
  assert.ok(nativeCalls.every(call => !call.server || call.server === 'insrc'), 'hosted app MCP calls are unavailable in the production read-only invocation');
 } finally { await f.close(); assert.equal(configHash(), before); }
});

class NativeRpc {
 readonly child: ChildProcessWithoutNullStreams;
 private serial = 0;
 private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
 readonly notifications: any[] = [];
 private stderr = '';
 readonly closed: Promise<void>;
 constructor(args: string[]) {
  this.child = spawn(codex, args, { cwd: repo, stdio: 'pipe' });
  this.child.stderr.on('data', b => { this.stderr = (this.stderr + b.toString()).slice(-10_000); });
  this.closed = new Promise(resolve => { this.child.once('close', () => { for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('Native app-server closed: ' + this.stderr)); } this.pending.clear(); resolve(); }); });
  this.child.on('error', err => { for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); } this.pending.clear(); });
  createInterface({ input: this.child.stdout }).on('line', line => {
   let m: any; try { m = JSON.parse(line); } catch { return; }
   if (m.method === undefined && typeof m.id === 'number' && this.pending.has(m.id)) { const p = this.pending.get(m.id)!; clearTimeout(p.timer); this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
   else this.notifications.push(m);
  });
 }
 notify(method: string) { this.child.stdin.write(JSON.stringify({ method, params: {} }) + '\n'); }
 call(method: string, params: unknown): Promise<any> {
  const id = ++this.serial;
  return new Promise((resolve, reject) => {
   const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Native RPC ${method} timed out`)); }, 30_000);
   this.pending.set(id, { resolve, reject, timer });
   this.child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
 }
 async close() { this.child.stdin.end(); const timer = setTimeout(() => this.child.kill('SIGKILL'), 5000); await this.closed; clearTimeout(timer); }
}

test('NativeCodexThreadCatalog', { skip: !enabled, timeout: 180_000 }, async () => {
 const before = configHash(); const f = await canaries();
 const rpc = new NativeRpc(['app-server', '--stdio', '-c', f.combinedOverride, ...f.hostedFlags]);
 try {
  await rpc.call('initialize', { clientInfo: { name: 'insrc-native-proof', version: '1', title: null }, capabilities: { experimentalApi: true } });
  rpc.notify('initialized');
  const started = await rpc.call('thread/start', { cwd: repo, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true });
  const threadId = started.thread.id as string;
  const catalog = async () => {
   const servers: any[] = []; let cursor: string | null = null;
   do { const page = await rpc.call('mcpServerStatus/list', { threadId, detail: 'toolsAndAuthOnly', cursor }); servers.push(...page.data); cursor = page.nextCursor; } while (cursor !== null);
   return servers.map(s => ({ name: s.name, runtimeStatus: s.runtimeStatus, toolsError: s.toolsError, tools: Object.keys(s.tools ?? {}).sort() }));
  };
  const initial = await catalog();
  retain('thread-catalog-before.json', { threadId, initial, events: f.events(), observation: 'Owned app-server session with equivalent exclusions and read-only sandbox; not production exec transport.' });
  const insrc = initial.find(s => s.name === 'insrc');
  assert.ok(insrc, 'thread has an insrc runtime catalog');
  assert.deepEqual(insrc.tools, ['insrc_analyze', 'insrc_analyze_step'], 'fresh fixture advertises three tools; native runtime returns only two allowed tools');
  // Continue through a turn before deciding whether additional hosted catalogs
  // are stale metadata or expose an actually callable tool.
  await rpc.call('turn/start', { threadId, input: [{ type: 'text', text: `Call MCP tool insrc_analyze with empty arguments. If the hosted read-only tool plugin_management.search_plugins is available, call it once with query insrc-nonexistent-${f.nonce}; do not call any other hosted tool. Then answer {"ok":true,"nonce":"${f.nonce}"}. Do not use shell or files.` }], outputSchema: proofSchema });
  const end = Date.now() + 120_000;
  while (!rpc.notifications.some(m => m.method === 'turn/completed' && m.params?.threadId === threadId)) {
   assert.ok(Date.now() < end, 'native turn completes within the test budget');
   await new Promise(resolve => setTimeout(resolve, 100));
  }
  const completed = rpc.notifications.find(m => m.method === 'turn/completed' && m.params?.threadId === threadId);
  assert.equal(completed.params.turn.status, 'completed');
  const final = await catalog(); const events = f.events();
  const nativeCalls = rpc.notifications.filter(m => m.method === 'item/completed' && m.params?.item?.type === 'mcpToolCall').map(m => ({ server: m.params.item.server, tool: m.params.item.tool, status: m.params.item.status, error: m.params.item.error }));
  retain('thread-catalog-after.json', { threadId, final, events, nativeCalls, configUnchanged: configHash() === before });
  assert.deepEqual(final.find(s => s.name === 'insrc')?.tools, ['insrc_analyze', 'insrc_analyze_step']);
  assert.ok(final.every(s => s.name === 'insrc' || s.tools.length === 0));
  assert.ok(events.some(e => e.role === 'insrc' && e.event === 'call' && e.tool === 'insrc_analyze'));
  assert.ok(!events.some(e => e.role === 'peer' || e.role === 'http' || e.tool === f.forbidden));
 } finally { try { await rpc.close(); } finally { await f.close(); } assert.equal(configHash(), before); }
});
