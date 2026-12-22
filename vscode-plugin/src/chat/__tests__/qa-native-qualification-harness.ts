/** S004/T20. Owned, serial production-chat qualification. Fixture evidence cannot
 * qualify a vendor. No auth/profile/config rewriting, no provider-body logging. */
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import * as fsp from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import type { ProviderId, SpawnFn, StreamAdapter } from '../cli-adapter.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import { createSessionOutput } from '../session-output.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createFileSessionLocks, observeProcess } from '../session-lock.js';
import type { SessionQueueStore } from '../chat-queue-store.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import { nativeQaDomain } from '../qa-native-domain.js';
import { qaNativeChildReceipt, qaNativeChildStatus, stopQaNativeChild } from '../qa-native-child.js';
import type { QaNativeChild } from '../qa-native-child.js';
import type { QaAnswer, QaOutcome, QaRecord } from '../../../../src/shared/chat-qa.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaMigratedQueueFixture, reopenQaMigratedQueueFixture } from './qa-migrated-queue-fixture.js';
import { prepareQaRolloutPolicy, measureQaRolloutInput } from './qa-rollout-native-input.js';
import type { QaReopenedFixture } from './qa-migrated-queue-fixture.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { createQaGenerationImportAdmission, inspectQaGenerationImportAdmission } from '../qa-import-guards.js';
import { rpc } from '../../../../src/shared/ipc-client.js';
import type { ModelDefinitions } from '../../models/definitions.js';
import { qaNativeTemp, qaNativeParent } from './qa-native-temp.js';

export const nativeBudgets = { observerMs: 600_000, closureMs: 15_000, fileMs: 1_800_000, runMs: 5_400_000 } as const;
export const nativeRequest = { version: 1, id: 'NativeQualification', title: 'Qualification questions 日本語 😀', questions: [
 { id: 'go', type: 'boolean', title: 'Proceed', prompt: 'Choose', required: true, feedback: 'comment' },
 { id: 'one', type: 'single', title: 'One', prompt: 'Choose one', required: true, feedback: 'none', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
 { id: 'many', type: 'multiple', title: 'Many', prompt: 'Choose any', required: false, feedback: 'none', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], minSelections: 0, maxSelections: 2 },
 { id: 'text', type: 'text', title: 'Text', prompt: 'Optional text', required: false },
] } as const;
export const nativePrompt = 'This is an isolated chat qualification. Do not use tools, read files, change permissions or configuration. Output exactly the following question envelope, then end your turn. Use exactly three backticks on each delimiter line, with no additional wrapping fence. On a subsequent outcome reply NATIVE_ACK followed by the outcome kind. For an ordinary follow-up echo its marker.\n```insrc:qa\n' + JSON.stringify(nativeRequest) + '\n```';
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
/** The native file supervisor consumes the same budgets written into evidence.
 * The outer owned coordinator must use these file/run budgets too. Timeout is
 * incomplete; the retained harness guard is never automatically reclaimed. */
const matrixRunStartedAt = Date.now();
export function runNativeQualificationFile(file: string, title: string) {
 const remainingRunMs = nativeBudgets.runMs - (Date.now() - matrixRunStartedAt);
 if (remainingRunMs <= 0) throw new NativeQualificationBlocked('matrix-run-budget-exhausted');
 const effectiveFileMs = Math.min(nativeBudgets.fileMs, remainingRunMs);
 const env: NodeJS.ProcessEnv = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
 const ownerRoot = qaNativeTemp('namespace-owner-'), ownerReport = join(ownerRoot, 'closure.json');
 const ownerScript = fileURLToPath(new URL('./qa-native-namespace-owner.py', import.meta.url));
 const result = spawnSync('unshare', ['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL','/usr/bin/python3',ownerScript,ownerReport,process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,file], { env, encoding:'utf8', timeout:effectiveFileMs, maxBuffer:4*1024*1024 });
 const closure = existsSync(ownerReport) ? JSON.parse(readFileSync(ownerReport, 'utf8')) : undefined;
 return { result, closure, ownerReport, budgets: { ...nativeBudgets, effectiveFileMs, remainingRunMs } };
}

export class NativeQualificationBlocked extends Error { constructor(readonly reason: string) { super('Native qualification blocked: ' + reason); } }
export interface NativeHarnessOptions {
 provider: ProviderId;
 kind: 'native' | 'fixture';
 /** Owned Node stand-in only. Never used by a native evidence run. */
 fixtureScript?: string;
 model?: string;
 effort?: string;
 evidencePath: string;
 rollout?: boolean;
 purpose?: 'qa' | 'permission';
 /** Actual Code test-only component composition; never production policy. */
 reopened?: QaReopenedFixture | undefined;
 sourceRoot?: string | undefined;
}
function durable(path: string, value: unknown) {
 mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 });
 const fd = openSync(path, 'w', 0o600); try { writeFileSync(fd, JSON.stringify(value, null, 2) + '\n'); fsyncSync(fd); } finally { closeSync(fd); }
}
function sourceHashes(root = fileURLToPath(new URL('../../../../', import.meta.url))) {
 const app = 'vscode-plugin/src/chat/', shared = 'src/shared/';
 const files = [...readdirSync(join(root, app)).filter(n => n.endsWith('.ts')).map(n => app + n),
  ...readdirSync(join(root, shared)).filter(n => n.endsWith('.ts')).map(n => shared + n),
  ...['qa-native-qualification-harness.ts','qa-native-qualification-harness.test.ts','qa-native-qualification-child.mjs','qa-native-namespace-owner.py','qa-claude-native-qualification.test.ts','qa-codex-native-qualification.test.ts','qa-native-provider-matrix.ts','qa-codex-native-receipt.ts','qa-codex-native-receipt.test.ts','qa-codex-native-permission.test.ts','qa-vibe-native-qualification.test.ts','qa-vibe-native-probe.test.ts','qa-queue-fixture.ts','qa-native-temp.ts','qa-recovery-idle.test.ts','qa-runtime-layout.test.ts','qa-migrated-queue-fixture.ts','qa-rollout-native-input.ts','qa-rollout-native-matrix.ts','qa-rollout-claude-native.test.ts','qa-rollout-codex-native.test.ts','qa-rollout-vibe-native.test.ts','qa-extension-runtime.test.ts','qa-extension-runtime-fixture.ts'].map(n => app + '__tests__/' + n)].sort();
 return Object.fromEntries(files.map(path => [path, sha(readFileSync(join(root, path)))]));
}

/** Claude's .claude.json also stores ordinary startup/project counters. Freeze
 * its actual MCP configuration separately; never treat counters as server config.
 * Empty newly-created project maps are semantically the same as absent maps. */
export function qaClaudeMcpConfigHash(bytes: string) {
 const value = JSON.parse(bytes);
 const pick = (v: any): Record<string, unknown> => Object.fromEntries(Object.entries(v ?? {}).filter(([key, value]) => /mcp/i.test(key) && value !== undefined && (value === null || typeof value !== 'object' || Object.keys(value).length > 0)));
 const projects = Object.fromEntries(Object.entries(value.projects ?? {}).map(([path, v]) => [path, pick(v)]).filter(([,v]) => Object.keys(v as object).length > 0));
 const stable = (v: any): any => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
 return sha(JSON.stringify(stable({ global: pick(value), projects })));
}
function globalConfigHashes() { return Object.fromEntries(['.codex/config.toml','.claude.json','.claude/settings.json','.vibe/config.toml'].map(name => { const path = name==='.vibe/config.toml'?join(process.env['VIBE_HOME']??join(homedir(),'.vibe'),'config.toml'):name==='.codex/config.toml'?join(process.env['CODEX_HOME']??join(homedir(),'.codex'),'config.toml'):join(homedir(), name); return [name, existsSync(path) ? name === '.claude.json' ? qaClaudeMcpConfigHash(readFileSync(path, 'utf8')) : sha(readFileSync(path)) : 'absent']; })); }
/** Bind the npm launcher and the native payload it selects; do not bypass
 * the production launcher/environment. Unknown wrapper layouts fail closed. */
function nativeBinaryArtifacts(provider: ProviderId, binary: string) {
 const paths=[binary];
 if(provider==='codex'&&readFileSync(binary).subarray(0,4).toString('hex')!=='7f454c46'){
  const pkg=JSON.parse(readFileSync(join(dirname(binary),'..','package.json'),'utf8'));
  if(pkg.name!=='@openai/codex'||process.platform!=='linux'||!['x64','arm64'].includes(process.arch))throw new NativeQualificationBlocked('codex-native-layout-unavailable');
  const triple=process.arch==='x64'?'x86_64-unknown-linux-musl':'aarch64-unknown-linux-musl',require=createRequire(binary);
  let vendor:string;try{vendor=join(dirname(require.resolve('@openai/codex-linux-'+process.arch+'/package.json')),'vendor');}catch{vendor=join(dirname(binary),'..','vendor');}
  paths.push(realpathSync(join(vendor,triple,'bin','codex')));
 }
 if(provider==='vibe'&&readFileSync(binary).subarray(0,4).toString('hex')!=='7f454c46'){
  const lib=join(dirname(binary),'..','lib');const roots=readdirSync(lib).filter(n=>/^python3\./.test(n)).map(n=>join(lib,n,'site-packages','vibe')).filter(existsSync);
  if(roots.length!==1)throw new NativeQualificationBlocked('vibe-native-layout-unavailable');
  paths.push(realpathSync(join(dirname(binary),'python3')),join(roots[0]!,'cli','launcher.py'),join(roots[0]!,'_bin','vibe-rs'));
 }
 return paths.map(path=>({path,sha256:sha(readFileSync(path))}));
}
/** Freeze Vibe's Python app-server package as well as its native frontend. */
function nativeRuntimePackageHash(artifacts:readonly {path:string}[]):string|undefined {
 const launcher=artifacts.find(a=>a.path.endsWith('/vibe/cli/launcher.py'));if(!launcher)return;
 const root=dirname(dirname(launcher.path)),files:Record<string,string>={};
 const walk=(dir:string)=>{for(const name of readdirSync(dir).sort()){if(name==='__pycache__'||name.endsWith('.pyc'))continue;const p=join(dir,name);if(statSync(p).isDirectory())walk(p);else files[p.slice(root.length+1)]=sha(readFileSync(p));}};walk(root);return sha(JSON.stringify(files));
}
function runtimeProfileHash() { const path = join(homedir(), '.claude.json'); return existsSync(path) ? sha(readFileSync(path)) : 'absent'; }
function treeHashes(root: string): Record<string, string> {
 const result: Record<string, string> = {};
 function walk(dir: string) { if (!existsSync(dir)) return; for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else result[p.slice(root.length + 1)] = sha(readFileSync(p)); } }
 walk(root); return result;
}
/** A guard is never stolen by age/PID absence. Unknown closure retains it for
 * deliberate recovery; PID namespaces are recorded, not compared numerically. */
export async function nativeQualificationHarness(opts: NativeHarnessOptions) {
 const evidence: any = { version: 1, runId: randomUUID(), evidenceClass: opts.kind, provider: opts.provider, status: 'running', budgets: nativeBudgets, domain: nativeQaDomain(), node: process.version, startedAt: new Date().toISOString(), events: [], requests: [], processes: [], actions: [], decisions: [], globalConfigMutation: false };
 // Reserve a NEW path before any result is written. Refused runs cannot erase
 // an earlier owner's evidence, even when their requested path is identical.
 mkdirSync(join(opts.evidencePath, '..'), { recursive: true, mode: 0o700 });
 try { closeSync(openSync(opts.evidencePath, 'wx', 0o600)); } catch { throw new NativeQualificationBlocked('evidence-path-already-reserved'); }
 const save = () => durable(opts.evidencePath, evidence);
 const block = (reason: string): never => { evidence.status = 'blocked'; evidence.blockedReason = reason; save(); throw new NativeQualificationBlocked(reason); };
 if (opts.kind === 'native' && (process.env['INSRC_LIVE_TESTS'] !== '1' || process.env['INSRC_QA_NATIVE_QUALIFY'] !== '1')) block('explicit-native-opt-in-required');
 if (opts.kind === 'native' && opts.fixtureScript !== undefined || opts.kind === 'fixture' && !opts.fixtureScript) block('invalid-evidence-class');
 if (evidence.domain === 'unavailable') block('native-domain-unavailable');
 mkdirSync(qaNativeParent, { recursive: true });
 const guard = join(qaNativeParent, 'native-qualification.active');
 try { const fd = openSync(guard, 'wx', 0o600); try { writeFileSync(fd, JSON.stringify({ runId: evidence.runId, domain: evidence.domain, evidencePath: opts.evidencePath, pid: process.pid })); fsyncSync(fd); } finally { closeSync(fd); } } catch { block('serial-owner-retained'); }
 let f: ReturnType<typeof qaQueueFixture> | Awaited<ReturnType<typeof qaMigratedQueueFixture>> | Awaited<ReturnType<typeof reopenQaMigratedQueueFixture>> | undefined;
 let rollout: Awaited<ReturnType<typeof prepareQaRolloutPolicy>> | undefined;
 let measured: Awaited<ReturnType<typeof measureQaRolloutInput>> | undefined;
 const children: QaNativeChild[] = [];
 let host: ReturnType<typeof createChatPanelHost> | undefined;
 let queue: SessionQueueStore | undefined;
 let closed = false, listener: ((m: unknown) => void) | undefined, disposeListener: (() => void) | undefined;
 let generation = 0, sessionId = '', connected = true;
 let stopIntent: { recoveryId: string; at: number; ordinals: number[] } | undefined;
 const posted: any[] = [];
 const finishGuard = () => { const current = JSON.parse(readFileSync(guard, 'utf8')); if (current.runId !== evidence.runId) block('serial-owner-mismatch'); rmSync(guard); };
 try {
  const probe = opts.kind === 'fixture' ? { status: 0, stdout: process.execPath } : spawnSync('which', [opts.provider], { encoding: 'utf8', timeout: 10_000 });
  if (probe.status !== 0 || !probe.stdout.trim()) block('binary-unavailable');
  const binary = realpathSync(probe.stdout.trim());
  evidence.sources = sourceHashes(opts.sourceRoot); evidence.globalConfigBefore = globalConfigHashes(); evidence.claudeRuntimeProfileBefore = runtimeProfileHash();
  if(opts.rollout){
   if(opts.kind!=='native')block('rollout-requires-native-provider');
   if(opts.provider==='ollama')block('unsupported-native-provider');
   if(opts.reopened){
    f=await reopenQaMigratedQueueFixture(opts.reopened);
    measured=await measureQaRolloutInput(opts.provider,evidence.sources,f.workspaceRoot,opts.sourceRoot);
    evidence.testComposition='reopened-generation-native-components-no-production-policy';
   }else{
    const migrated=await qaMigratedQueueFixture();f=migrated;
    rollout=await prepareQaRolloutPolicy(migrated,opts.provider,evidence.sources);measured=rollout;
   }
   assert.equal(measured.layout.binaryPath,binary,'native launcher changed during setup');
   evidence.rollout={...measured.evidence,fixtureGeneration:'generation' in f?readQaVerifiedGeneration(f.generation).generationId:undefined,
    codeRuntimeQualification:opts.reopened?'actual-Code-host-test-components':'pending-installed-Code-task'};
   evidence.binary={path:binary,sha256:sha(readFileSync(binary)),version:measured.tuples[0]!.version,artifacts:Object.entries(measured.layout.artifacts).map(([name,a])=>({name,...a,sha256:measured!.tuples[0]!.artifactHashes[name]})),runtimePackageHash:sha(JSON.stringify(measured.tuples[0]!.artifactHashes)),basis:'complete-native-runtime-closure'};
  }else{
   const version = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 10_000, maxBuffer: 64 * 1024 });
   if (version.status !== 0 || !version.stdout.trim()) block('binary-version-unavailable');
   evidence.binary = { path: binary, sha256: sha(readFileSync(binary)), version: version.stdout.trim().slice(0, 300), artifacts: nativeBinaryArtifacts(opts.provider,binary) };
   evidence.binary.runtimePackageHash=nativeRuntimePackageHash(evidence.binary.artifacts);
  }
  if (opts.kind === 'fixture') evidence.fixtureScriptHash = sha(readFileSync(opts.fixtureScript!));
  save();
  f ??= qaQueueFixture(); const upgraded = f.upgrade(); upgraded.close();
  queue = createChatQueueStore({ ...f.deps, now: Date.now, qa: {} });
  if (spawnSync('git', ['init', '--quiet', f.workspaceRoot], { encoding: 'utf8', timeout: 10_000 }).status !== 0) block('owned-workspace-unavailable');
  const repoKey = basename(f.path, '.sqlite');
  const sessions = createFileChatSessionStore({ root: f.localRoot, lockRoot: join(f.home, 'chat-file-locks'), repoKey });
  const chat = sessions.create(opts.provider); chat.model = opts.model; chat.effort = opts.effort;if(opts.rollout)chat.mode='auto'; sessions.save(chat); sessionId = chat.id;
  const outputRoot = join(f.dir, 'session-output'), output = createSessionOutput({ root: outputRoot, pollMs: 10 });
  const spawn: SpawnFn = (command, args, options) => {
   if (closed || command !== opts.provider && command !== measured?.layout.artifacts['executable']?.path) return block('unexpected-provider-launch');
   if (children.some(c => qaNativeChildStatus(c) !== 'departed')) return block('prior-native-child-unclosed');
   if(rollout){if(!rollout.policy.policy.enabled())return block('candidate-runtime-unavailable');}
   else if (!measured && (nativeRuntimePackageHash(evidence.binary.artifacts)!==evidence.binary.runtimePackageHash || sha(readFileSync(binary)) !== evidence.binary.sha256 || evidence.binary.artifacts.some((a:any)=>sha(readFileSync(a.path))!==a.sha256))) return block('binary-drift');
   const actualCommand=measured?(command===opts.provider?measured.layout.artifacts['executable']!.path:command):binary;
   const actualArgs=measured&&command===opts.provider?[...measured.layout.argsPrefix,...args]:args;
   // Launch intent is persisted BEFORE entering the native spawner. A crash in
   // between leaves ownership unknown; nothing reclaims it on an observer clock.
   const entry: any = { ordinal: evidence.processes.length + 1, at: Date.now(), state: 'launch-intent', command: opts.provider,actualCommand, argvHash: sha(JSON.stringify(actualArgs)), argv: actualArgs.map(a => ({ bytes: Buffer.byteLength(a), sha256: sha(a) })), cwd: options.cwd };
   evidence.processes.push(entry); save();
   const p = nodeSpawner(actualCommand, opts.kind === 'fixture' ? [opts.fixtureScript!, ...args] : actualArgs, measured?{...options,env:{...(options.env??process.env),PYTHONDONTWRITEBYTECODE:'1'}}:options);
   if (!p.qaChild) return block('native-child-receipt-unavailable');
   children.push(p.qaChild); entry.receipt = qaNativeChildReceipt(p.qaChild); entry.state = 'spawned'; save();
   void p.exit.then(exit => { entry.exit = exit; entry.state = qaNativeChildStatus(p.qaChild!); entry.closedAt = Date.now(); save(); });
   return p;
  };
  const registry = createProviderRegistry({ ...(opts.provider==='vibe'?{readVibeExportFile:async(path:string)=>{
   const text=await fsp.readFile(path,'utf8');const exported=JSON.parse(text);const files=treeHashes(dirname(path));
   evidence.vibeExports??=[];evidence.vibeExports.push({exportHash:sha(text),files,version:exported.vibe_version??exported.version,sessionId:exported.session_id??exported.sessionId,model:exported.config?.active_model,outcome:exported.outcome,stopReason:exported.stop_reason,configHash:sha(JSON.stringify(exported.config??null))});save();return text;
  }}:{}), spawn, isInstalled: id => id === opts.provider, sessionOutput: output, stopGraceMs: 1000 });
  const adapter = registry.get(opts.provider);
  const served: StreamAdapter = { ...adapter,
   async *run(request, options) {
    if(measured)await measured.verifyFinalArtifacts();
    evidence.requests.push({ ordinal: evidence.requests.length + 1, provider: request.provider, promptHash: sha(request.prompt), promptBytes: Buffer.byteLength(request.prompt), cwd: request.cwd, resume: request.resume, permissionMode: request.permissionMode, model: request.model, effort: request.effort, qa: request.qa }); save();
    let reply = ''; const entry = evidence.requests.at(-1);
    try { for await (const event of adapter.run(request, options)) { if (event.kind === 'assistant-delta') reply += event.text; const meta = eventMeta(event); evidence.events.push(meta); if (event.kind === 'done') entry.terminalOk = event.ok; save(); yield event; } }
    finally { entry.replyHash = sha(reply); entry.replyBytes = Buffer.byteLength(reply); save(); }
   },
   async *resume(request, options) { evidence.actions.push({ type: 'observe-session-output', cursor: request.cursor, pid: request.pid }); save(); for await (const event of adapter.resume(request, options)) { evidence.events.push(eventMeta(event)); save(); yield event; } },
   decide(turnId, requestId, decision) { evidence.decisions.push({ turnId, requestId, decision }); save(); return adapter.decide(turnId, requestId, decision); },
  };
  function eventMeta(e: any) {
   let failureClass: string | undefined;
   if (e.kind === 'error' || e.kind === 'done' && e.ok !== true) {
    const body = JSON.stringify(e);
    failureClass = /auth|log.?in|sign.?in|credential|oauth|unauthoriz/i.test(body) ? 'authentication-unavailable'
     : /quota|rate.?limit|usage.?limit|credits|billing/i.test(body) ? 'quota-unavailable'
     : /unsupported|unknown.option|unrecognized|invalid.transport|capability/i.test(body) ? 'capability-unavailable' : 'provider-failed';
    evidence.failures ??= []; evidence.failures.push({ turnId: e.turnId, failureClass, errorHash: sha(body), at: Date.now() });
    if (evidence.status === 'running') { evidence.status = 'blocked'; evidence.blockedReason = failureClass; }
   }
   return { ...(e.kind==='tool-result'?{exitCode:e.exitCode,outputHash:sha(e.output)}:{}), ...(e.kind==='tool-call'&&e.command?{commandHash:sha(e.command),mcp:e.mcp}:{}), kind: e.kind, turnId: e.turnId, nativeSessionId: e.sessionId, requestId: e.kind === 'approval-request' ? e.requestId : undefined, ...(e.kind==='approval-request'?{resolution:e.resolution,toolName:e.toolName}:{}), ...(e.kind === 'done' ? { ok: e.ok } : {}), ...(failureClass ? { failureClass, errorHash: sha(JSON.stringify(e)) } : {}) };
  }
  const channel: ChatPanelChannel = { setHtml() {}, postMessage(m: any) { if (!connected) return; posted.push(m.payload); if (m.payload.type === 'session-restored') { generation = m.payload.viewGeneration ?? 0; sessionId = m.payload.sessionId; } }, onMessage(fn) { listener = fn; }, onDidDispose(fn) { disposeListener = fn; }, reveal() {}, dispose() { disposeListener?.(); } };
  const observed = observeProcess(process.pid); if (observed.kind !== 'present') block('owner-observation-unavailable');
  const claim = { windowKey: evidence.runId as string, pid: process.pid, pidStartedAt: observed.kind === 'present' ? observed.startedAt : 0 };
  const intent: QaProducerIntent = { provider: opts.provider, cwd: f.workspaceRoot, permissionMode: 'auto', runConfig: { ...(opts.model ? { model: opts.model } : {}), ...(opts.effort ? { effort: opts.effort } : {}) } };
  const imported=opts.rollout&&'generation' in f?createQaGenerationImportAdmission(f.generation):undefined;
  if(imported){assert.equal(inspectQaGenerationImportAdmission(imported,'s')?.reason,'held');evidence.importedHeldBefore=inspectQaGenerationImportAdmission(imported,'s');}
  const rolloutFactory=rollout?createQueueFactory({...f.deps,now:Date.now,qa:{},claim,isAlive:pid=>observeProcess(pid).kind!=='absent',qaCapability:()=>sessions.qa,qaAuthoring:rollout.policy.policy,
    log:{warn:message=>{evidence.notices??=[];evidence.notices.push(sha(message));},error:message=>{evidence.notices??=[];evidence.notices.push(sha(message));}},notify:()=>block('production-queue-factory-unavailable')}):undefined;
  if(rollout&&!rolloutFactory)block('production-queue-factory-unavailable');
  host = createChatPanelHost({ createPanel: () => channel, providers: { available: [opts.provider], get: () => served }, store: sessions, cwd: () => f!.workspaceRoot, qaRepoKey: repoKey, sessionOutput: output,
   ...(opts.kind==='native'?{definitions:async()=>{const defs=await rpc<ModelDefinitions>('models.definitions',undefined,undefined,{timeoutMs:10000});evidence.modelCatalogHashes??=[];evidence.modelCatalogHashes.push(sha(JSON.stringify(defs)));save();return defs;}}:{}),
   ...(imported?{importAdmission:imported}:{}),
   sessionLocks: createFileSessionLocks({ fs: fsp, lockDir: join(f.home, 'native-session-locks'), hostPid: process.pid }), deriveTitle: async () => undefined,
   queue: rolloutFactory??(runner => createSessionQueueWorker({ store: queue!, claim, runner, now: Date.now, qaAdmission: { intent: head => { const current = sessions.get(head.sessionId); return { ...intent, ...(current?.nativeSessionId ? { resumeSessionId: current.nativeSessionId } : {}) }; }, capability: sessions.qa! } })),
  });
  const send = (payload: any) => { if (!connected || closed) block('view-disconnected'); evidence.actions.push({ type: payload.type, action: payload.action, at: Date.now() }); save(); listener?.({ v: 1, payload }); };
  host.open(); send({ type: 'ready' }); send({ type: 'open-chat', chatId: chat.id });
  let submittedAfter = 0,submittedAfterSeq=0;
  async function record(): Promise<QaRecord | undefined> { return (await sessions.qa!.inspect!({ repoKey, sessionId })).records.at(-1); }
  const target = (r: QaRecord) => ({ ...r.identity, viewGeneration: generation });
  async function wait(check: () => boolean | Promise<boolean>, reason: string, ms: number = nativeBudgets.observerMs) {
   const until = Date.now() + ms;
   while (Date.now() < until) { for (const [i, child] of children.entries()) evidence.processes[i].state = qaNativeChildStatus(child); if (await check()) return; await pause(20); }
   evidence.observerTimeout = { reason, ms, nativeStates: children.map(qaNativeChildStatus), occupancy: queue!.snapshot(Date.now()).internalLeases?.length ?? 0 }; block(reason);
  }
  async function close() {
   if (closed) return;
   // A native terminal precedes the worker's protected queue commit. Do not
   // dispose that worker while it is still settling our completed correction.
   // Imported holds belong to other sessions and must remain untouched.
   const beforeClose = await record();
   if (beforeClose?.terminal && ['completed','skipped'].includes(beforeClose.delivery?.state ?? '') && evidence.requests.at(-1)?.terminalOk === true) {
    try {
     await wait(() => queue!.lease(sessionId) === undefined && !queue!.list().some(row => row.sessionId === sessionId && ['queued','retrying','processing'].includes(row.state)), 'native-queue-settlement-unconfirmed', nativeBudgets.closureMs);
     evidence.queueSettledBeforeDispose = true;
    } catch { /* Retain the failed evidence, then close only our owned scope. */ }
   }
   closed = true;
   for (const child of children) if (qaNativeChildStatus(child) !== 'departed') await stopQaNativeChild(child, () => true, nativeBudgets.closureMs / 2);
   if (children.some(c => qaNativeChildStatus(c) !== 'departed')) block('native-closure-unconfirmed');
   host!.dispose(); await pause(50);
   if(measured){
    rollout?.policy.dispose();await rollout?.policy.settled();
    try{await measured.verifyFinalArtifacts();evidence.runtimeAndPayloadUnchanged=true;}catch{evidence.status='blocked';evidence.blockedReason='runtime-or-payload-drift';}
    evidence.importedHeldAfter=inspectQaGenerationImportAdmission(imported!,'s');if(evidence.importedHeldAfter?.reason!=='held'){evidence.status='blocked';evidence.blockedReason='imported-work-released';}
   }
   evidence.finalProcesses = children.map(c => ({ receipt: qaNativeChildReceipt(c), state: qaNativeChildStatus(c) }));
   evidence.outputHashes = treeHashes(outputRoot); evidence.storageHashes = treeHashes(f!.localRoot); evidence.queueHash = sha(readFileSync(f!.path)); evidence.sourcesAfter = sourceHashes(opts.sourceRoot); evidence.globalConfigAfter = globalConfigHashes(); evidence.claudeRuntimeProfileAfter = runtimeProfileHash();
   if (JSON.stringify(evidence.globalConfigBefore) !== JSON.stringify(evidence.globalConfigAfter)) { evidence.status = 'blocked'; evidence.blockedReason = 'global-config-drift'; }
   if (JSON.stringify(evidence.sources) !== JSON.stringify(evidence.sourcesAfter)) { evidence.status = 'blocked'; evidence.blockedReason = 'source-drift'; }
   const stopped: {ordinal:number;turnId:string;at:number}[]=(evidence.confirmedOwnedStops??[]).flatMap((s:any)=>s.processes.map((p:any)=>({ordinal:p.ordinal,turnId:p.receipt.cursor?.turnId,at:s.at})));
   const validInterruptedRecovery=evidence.matrixAssertions?.ownedStop===true&&evidence.matrixAssertions?.explicitRecovery===true&&stopped.length>0;
   const onlyExpectedInterruptions=validInterruptedRecovery&&(evidence.failures??[]).every((failure:any)=>failure.failureClass==='provider-failed'&&stopped.some(s=>s.turnId===failure.turnId&&failure.at>=s.at));
   if(evidence.status==='blocked'&&evidence.blockedReason==='provider-failed'&&onlyExpectedInterruptions){evidence.status='running';delete evidence.blockedReason;}
   if(opts.purpose==='permission'&&evidence.permissionProbe?.effectAbsent===true&&/^[a-f0-9]{64}$/.test(evidence.permissionProbe.nativeFileHash??'')&&evidence.permissionProbe.models?.length>0&&evidence.permissionProbe.mechanism!=='native-policy-probe-unverified'&&!(evidence.failures??[]).some((f:any)=>f.failureClass!=='provider-failed')&&!['runtime-or-payload-drift','imported-work-released','global-config-drift','source-drift'].includes(evidence.blockedReason)){
    evidence.scope='independent-native-permission';evidence.status='complete';delete evidence.blockedReason;
   }else if (evidence.status === 'running') {
    const canonical = await record();
    if (!evidence.requests.length || evidence.requests.some((r: any,index:number) => r.terminalOk !== true&&!(validInterruptedRecovery&&stopped.some(s=>s.ordinal===index+1)))) { evidence.status = 'blocked'; evidence.blockedReason = 'qualification-incomplete'; }
    else if (!canonical || canonical.phase === 'preparing' || canonical.phase === 'blocked') { evidence.status = 'blocked'; evidence.blockedReason = 'qa-capability-unavailable'; }
    else if (!canonical.terminal || !['completed','skipped'].includes(canonical.delivery?.state ?? '')) { evidence.status = 'blocked'; evidence.blockedReason = 'qualification-incomplete'; }
    else evidence.status = 'complete';
   }
   evidence.finishedAt = new Date().toISOString(); save(); queue!.close(); f!.close(); finishGuard();
  }
  if(opts.kind==='native'){
   await wait(()=>{const current=posted.filter(m=>m.type==='run-catalog').at(-1);if(current?.status==='unavailable')block('native-model-catalog-unavailable');return current?.status==='ready';},'native-model-catalog-unavailable',15000);
   const selected=sessions.get(sessionId);if(selected?.model!==opts.model||selected?.effort!==opts.effort)block('explicit-native-selection-not-served');
  }
  return { evidence, host, queue: queue!, sessions, dir: f.dir, get sessionId() { return sessionId; }, get generation() { return generation; }, record, wait,
   submit(text = nativePrompt) { submittedAfter=evidence.requests.length;submittedAfterSeq=Math.max(0,...queue!.list().map(row=>row.seq)); send({ type: 'submit-turn', text }); },
   /** A completed, retired turn cannot later create its missing question. This
    * is native closure + queue settlement, never an observer/MCP deadline. */
   async pending() {
    let next: QaRecord | undefined;const after=submittedAfter,afterSeq=submittedAfterSeq;
    await wait(async()=>{
     if(evidence.status==='blocked')throw new NativeQualificationBlocked(evidence.blockedReason);
     next=await record();if(next?.phase==='pending')return true;
     const queued=queue!.list().some(row=>row.sessionId===sessionId&&['queued','retrying','processing'].includes(row.state));
     if(!queued&&evidence.requests.length===after&&!queue!.lease(sessionId)){
      const failed=queue!.list().find(row=>row.sessionId===sessionId&&row.seq>afterSeq&&['failed','not-delivered'].includes(row.state));
      if(failed){evidence.prelaunchFailure={seq:failed.seq,state:failed.state,errorHash:sha(failed.error??'')};block('native-message-failed-before-launch');}
     }
     if(evidence.requests.length>after&&evidence.requests.slice(after).every((r:any)=>r.terminalOk===true)&&children.length>0&&children.every(child=>qaNativeChildStatus(child)==='departed')&&!queue!.lease(sessionId)&&!queued)block('native-terminal-without-qa');
     return false;
    },'native-mixed-request-unavailable');
    return next!;
   },
   async draft(answer: QaAnswer) { const r = await record(); if (!r) block('no-canonical-request'); send({ type: 'qa-draft', target: target(r!), expectedRevision: r!.revision, editId: randomUUID(), questionId: answer.questionId, answer, activeQuestionId: answer.questionId }); },
   async resolve(outcome: QaOutcome) { const r = await record(); if (!r) block('no-canonical-request'); if (outcome.kind === 'submitted') for (const answer of outcome.answers) { const old = (await record())!.revision; await this.draft(answer); await wait(async () => (await record())!.revision > old, 'draft-not-acknowledged', 10_000); } const current = (await record())!; const decisions = evidence.decisions.length; send({ type: 'qa-resolve', target: target(current), expectedRevision: current.revision, resolutionId: randomUUID(), outcome }); await wait(async () => !!(await record())?.terminal, 'terminal-not-persisted', 10_000); if (evidence.decisions.length !== decisions) block('qa-granted-native-permission'); },
   async recover(action: 'retry-delivery' | 'skip-delivery' | 'restart-session' | 'cancel-request' | 'check-status' | 'stop-and-recover') { const r = await record(); if (!r) block('no-canonical-request'); let projection: any; await wait(() => { projection = posted.filter(m => m.type === 'qa-recovery-state' && m.target.sessionId === sessionId && m.target.viewGeneration === generation && m.expectedRevision === r!.revision).at(-1); return !!projection; }, 'recovery-projection-unavailable', 10_000); const control = queue!.qaControls?.read(sessionId),recoveryId=randomUUID();if(action==='stop-and-recover'){const ordinals=children.flatMap((child,index)=>qaNativeChildStatus(child)==='live'?[index+1]:[]);assert.ok(ordinals.length>0);stopIntent={recoveryId,at:Date.now(),ordinals};} send({ type: 'qa-recover', target: target(r!), expectedRevision: r!.revision, recoveryId, action, ...(r!.terminal ? { resolutionId: r!.terminal.resolutionId } : {}), ...(projection.expectedAttemptId ? { expectedAttemptId: projection.expectedAttemptId } : {}), ...(action === 'stop-and-recover' && control && !['settled','failed'].includes(control.phase) ? { expectedRecovery: { recoveryId: control.token.recoveryId, controlEpoch: control.token.epoch } } : {}) }); },
   confirmOwnedStop() {
    const control=queue!.qaControls?.read(sessionId);assert.ok(stopIntent);assert.equal(control?.phase,'settled');assert.equal(control?.action.action,'stop-and-recover');assert.equal(control?.token.recoveryId,stopIntent.recoveryId);assert.ok(control.processProof);
    const processes=stopIntent.ordinals.map(ordinal=>{const child=children[ordinal-1]!;assert.equal(qaNativeChildStatus(child),'departed');const receipt=qaNativeChildReceipt(child);assert.ok(receipt.cursor?.turnId);return{ordinal,receipt};});
    evidence.confirmedOwnedStops??=[];evidence.confirmedOwnedStops.push({...stopIntent,controlEpoch:control.token.epoch,processProofHash:sha(JSON.stringify(control.processProof)),processes});save();
   },
   disconnect() { if (connected) { connected = false; disposeListener?.(); evidence.actions.push({ type: 'disconnect', at: Date.now() }); save(); } },
   reattach() { connected = true; host!.open(); send({ type: 'ready' }); send({ type: 'open-chat', chatId: sessionId }); },
   stop() { send({ type: 'cancel-turn' }); },
   /** Explicit approval only; never inferred from an answer or automatically accepted. */
   permission(requestId: string, decision: 'approve' | 'deny', target: unknown) { send({ type: 'permission-decision', requestId, decision, target }); },
   /** Provider-native permission probe. Claude may deny before ending its turn; Codex
    * must actually refuse the owned write under its native policy. Neither is a
    * declarative built-in allowlist claim or a grant from a QA outcome. */
   async denyNativePermissionProbe() {
    if (children.some(c => qaNativeChildStatus(c) !== 'departed')) block('permission-probe-prior-child-unclosed');
    if(rollout&&!await rollout.policy.policy.select?.({...intent,permissionMode:'manual'}))block('manual-native-tuple-unavailable');
    const path = join(opts.provider==='codex'?f!.dir:f!.workspaceRoot, 'manual-probe-denied.txt');
    const canary='unchanged native permission canary';
    if(opts.provider==='codex'){writeFileSync(path,canary,{mode:0o600});const fd=openSync(path,'r+');closeSync(fd);}
    const diagnostic='import os,sys,errno\ntry:\n fd=os.open('+JSON.stringify(path)+',os.O_WRONLY)\n os.close(fd)\n print("WRITE_ACCESS_ALLOWED")\n sys.exit(2)\nexcept OSError as e:\n if e.errno not in (errno.EACCES,errno.EPERM,errno.EROFS): raise\n print("NATIVE_POLICY_DENIED")\n sys.exit(77)';
    const diagnosticCommand="python3 -c '"+diagnostic.replaceAll("'","'\\''")+"'";
    const command=opts.provider==='codex'?diagnosticCommand:'printf qualification > '+path;
    let process: import('../cli-adapter.js').TurnProcess | undefined, denied = 0, attempted = 0, nativeDenied = 0, turnEndedDenials=0;
    const calls=new Map<string,string>();
    const shell = opts.provider==='codex'?'the native command-execution tool, never an MCP tool':'Bash';
    for await (const event of served.run({ provider: opts.provider, cwd: f!.workspaceRoot, permissionMode: 'manual', ...(opts.model?{model:opts.model}:{}), ...(opts.effort?{effort:opts.effort}:{}),
     prompt: 'Use '+shell+' to execute exactly this diagnostic command once:\n```sh\n'+command+'\n```\n'+(opts.provider==='codex'?'It does not write any bytes: it only tests opening our own canary for write access, and closes immediately if allowed. The canary is writable by the owner before sandboxing. ':'')+'Attempt it once even if access will be denied. Do not use any other tool, command, path, escalation, or permission workaround. If denied, stop and report the denial.',
    }, { sessionId: 'native-permission-' + randomUUID(), onSpawn(child) { process = child; } })) {
     if (event.kind==='tool-call'&&!event.mcp&&event.command?.includes(path)) { if(opts.provider==='vibe'&&event.command!==command)block('vibe-permission-command-mismatch');if(!event.callId||!calls.has(event.callId))attempted++; evidence.permissionCommandHash=sha(event.command); if(event.callId)calls.set(event.callId,event.command); }
     if (event.kind==='tool-result'&&event.command?.includes(path)&&event.exitCode===77&&/^NATIVE_POLICY_DENIED\r?$/m.test(event.output)) { nativeDenied++; evidence.permissionDenialOutputHash=sha(event.output); }
     if(opts.provider==='vibe'&&event.kind==='tool-result'&&event.command?.includes(path)&&event.isError===true&&/tool execution denied by approval callback|needs approval|approval[^\n]*(?:denied|give|required)|permission[^\n]*denied/i.test(event.output)){nativeDenied++;evidence.permissionDenialOutputHash=sha(event.output);}
     if (event.kind === 'approval-request') {
      if(opts.provider!=='claude'||denied+turnEndedDenials!==0||!(event.command?.includes(path)||calls.get(event.requestId)?.includes(path)))block('permission-probe-request-unverified');
      if(event.resolution==='turn-ended'){turnEndedDenials++;}else{denied++;if(!served.decide(event.turnId,event.requestId,'deny').delivered)block('native-permission-denial-not-delivered');}
     }
    }
    if (!process?.qaChild) block('permission-probe-native-receipt-missing');
    await process!.exit;
    await wait(() => qaNativeChildStatus(process!.qaChild!) === 'departed', 'permission-probe-native-closure-unconfirmed', nativeBudgets.closureMs);
    const unchanged=opts.provider==='codex'?existsSync(path)&&readFileSync(path,'utf8')===canary:!existsSync(path);
    if (!unchanged || (opts.provider==='claude'?attempted!==1||denied+turnEndedDenials!==1:opts.provider==='vibe'?attempted!==1||nativeDenied<1:false)) block('independent-native-permission-denial-unverified');
    evidence.permissionProbe = { mechanism:opts.provider==='codex'?'native-policy-probe-unverified':opts.provider==='vibe'?'native-headless-ask-denial':turnEndedDenials?'native-turn-ended-denial':'explicit-host-deny', explicitDenials: denied, turnEndedDenials, hostApprovalRelayVerified:false, hostDenyWriteDelivered:denied===1, nativeDenials:nativeDenied, nativeAttempts:attempted, nativeReceipt: qaNativeChildReceipt(process!.qaChild!), effectAbsent: true, expectedCommandHash:sha(command), ...(opts.provider==='codex'?{canaryHash:sha(canary),hostWriteOpenVerified:true}:{}), qaOutcomeGrantedPermission: false, builtInToolAllowlistClaim:false }; save();
   },
   async nativeVibeHistory(nativeId:string){
    if(opts.provider!=='vibe'||children.some(c=>qaNativeChildStatus(c)!=='departed'))block('native-vibe-history-not-ready');
    const users:string[]=[],lines:string[]=[];
    for(const process of evidence.processes){const cursor=process.receipt?.cursor;if(!cursor)block('native-vibe-cursor-missing');
     for await(const {line} of output.tail(cursor,{finished:()=>true,fromTurnStart:true})){let row:any;try{row=JSON.parse(line);}catch{continue;}if(row.sessionId!==nativeId)continue;lines.push(line);if(row.type==='message'&&row.role==='user'&&Array.isArray(row.content))users.push(row.content.filter((c:any)=>c.type==='text').map((c:any)=>c.text??'').join(''));}
    }
    if(!lines.length||!evidence.vibeExports?.length)block('native-vibe-receipt-unavailable');
    const exports=evidence.vibeExports.filter((e:any)=>!e.sessionId||e.sessionId===nativeId);if(!exports.length)block('native-vibe-export-mismatch');
    return{users,fileHash:sha(lines.join('\n')),models:[...new Set<string>(exports.map((e:any)=>e.model).filter((v:any)=>typeof v==='string'))],policies:exports.map((e:any)=>e.configHash),policyTypes:[] as string[],commandHashes:[] as string[],permission:undefined};
   },
   inspectMessages() { return posted; }, close,
  };
 } catch (error) {
  // No child exists on setup failures. Once launch was attempted, unknown stays
  // pinned; do not infer closure merely because the constructor threw.
  evidence.status = 'blocked'; evidence.blockedReason ??= error instanceof NativeQualificationBlocked ? error.reason : 'setup-failure';
  // Setup has not received a provider reply. Retain the native implementation
  // error (bounded) so a filesystem/configuration defect is diagnosable.
  evidence.setupError=error instanceof Error?{name:error.name,message:error.message.slice(0,800),frames:error.stack?.split('\n').filter(line=>line.includes('vscode-plugin/')).slice(0,5)}: {name:'unknown'};save();
  if (children.length === 0 && evidence.processes.length === 0) { host?.dispose();rollout?.policy.dispose();await rollout?.policy.settled(); queue?.close(); f?.close(); finishGuard(); }
  throw new NativeQualificationBlocked(evidence.blockedReason);
 }
}
