/** Test-only launcher for bounded, isolated native VS Code processes. */
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { buildFocusAssets } from './scratch-code-focus-assets.js';
import { scratchHostWorkerBytes } from './scratch-host-worker-bundle.js';
import { startScratchOwnedProcess } from './scratch-owned-process.js';
import { runInProcessGroup } from '../../../../../src/shared/process-group.js';

export async function nativeScratchRun(fixture: string, options: { workspace?: boolean; timeoutMs?: number; bundleEditor?: (outdir: string) => Promise<unknown> } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-scratch-host-')), extension = join(root, 'extension'), out = join(extension, 'out');
  await mkdir(out, { recursive: true });
  if (options.workspace) await mkdir(join(root, 'workspace'), { recursive: true });
  const { bundleScratchEditor, pluginLogger } = await import('../../../../esbuild.mjs');
  await build({ entryPoints: [fileURLToPath(new URL(fixture, import.meta.url))], outfile: join(out, 'fixture.cjs'), bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['vscode'], plugins: [pluginLogger], logLevel: 'silent' });
  await writeFile(join(out,'scratch-validation-host-worker.js'),await scratchHostWorkerBytes());
  const candidateVariant = process.env['INSRC_NATIVE_FOCUS_CANDIDATE'] === '1' && !options.bundleEditor;
  if (candidateVariant) {
    await buildFocusAssets(fileURLToPath(new URL('../../../../../', import.meta.url)), false, join(out, 'scratch-editor'));
    const editor = join(out, 'scratch-editor/editor.js');
    await writeFile(editor, Buffer.concat([Buffer.from('globalThis.__scratchCodeFocusMode=true;\n'), await readFile(editor)]));
  } else await (options.bundleEditor ?? bundleScratchEditor)(join(out, 'scratch-editor'));
  await writeFile(join(extension, 'package.json'), JSON.stringify({ name: 'scratch-lifecycle-fixture', publisher: 'insrc-test', version: '0.0.1', engines: { vscode: '^1.141.0' }, main: './out/fixture.cjs', activationEvents: ['*'], contributes: { customEditors: [{ viewType: 'insrc.scratchpad.editor', displayName: 'Scratchpad qualification', selector: [{ filenamePattern: '*.md' }], priority: 'option' }] } }));
  return { root, async dispose(options: { retainFiles?: boolean } = {}) { if (!options.retainFiles) await rm(root, { recursive: true, force: true }); }, async launch(role: string, extraEnv: NodeJS.ProcessEnv = {}) {
    if (candidateVariant) extraEnv = { INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1', INSRC_NATIVE_PRIVATE_DISPLAY: '1', ...extraEnv };
    const runtimeAssets = Object.fromEntries(await Promise.all(['fixture.cjs', 'scratch-validation-host-worker.js', 'scratch-editor/editor.js', 'scratch-editor/editor.css', 'scratch-editor/validator.js', 'scratch-editor/find-worker.js'].map(async name => [name, createHash('sha256').update(await readFile(join(out, name))).digest('hex')])));
    const data = join(root, role, 'profile'); await mkdir(join(data, 'User'), { recursive: true });
    await writeFile(join(data, 'User', 'settings.json'), JSON.stringify({ 'chat.disableAIFeatures': extraEnv['INSRC_NATIVE_NO_AI']==='1', 'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'update.mode': 'none', 'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'files.simpleDialog.enable': true, 'files.hotExit': 'onExitAndWindowClose' }));
    const port = await new Promise<number>((resolve, reject) => { const server = createServer(); server.once('error', reject); server.listen(0, '127.0.0.1', () => { const addr = server.address(); if (!addr || typeof addr === 'string') { server.close(); reject(new Error('No debug port')); return; } server.close(() => resolve(addr.port)); }); });
    const env = { ...process.env, ...extraEnv, INSRC_NATIVE_ROLE: role, INSRC_NATIVE_DEBUG_PORT: String(port), INSRC_NATIVE_FIXTURE_ROOT: root, INSRC_NATIVE_FIXTURE_EXTENSION: extension };
    if(env['INSRC_NATIVE_OWNED_CODE']==='1'){
      const opener=join(root,role,'url-handler');await mkdir(opener,{recursive:true});
      await writeFile(join(opener,'xdg-open'),`#!/bin/sh
printf '%s\\n' "$@" >> "$INSRC_NATIVE_URL_LOG"
exit 0
`,{mode:0o700});
      env['PATH']=opener+':'+env['PATH'];env['BROWSER']=join(opener,'xdg-open');env['XDG_CURRENT_DESKTOP']='InsrcQualification';env['INSRC_NATIVE_URL_LOG']=join(root,role,'external-urls.log');
    }
    delete env['VSCODE_IPC_HOOK_CLI']; delete env['ELECTRON_RUN_AS_NODE'];
    // Recovery qualification deliberately ends the first process after its
    // durable checkpoint. This is an owned crash probe, not a timeout accepted
    // as success; failures never create the checkpoint and remain failures.
    const abort = new AbortController(); let restartRequested = false, checking = false;
    const failed=setInterval(()=>{void readFile(join(root,`${role}.json`),'utf8').then(text=>{if(JSON.parse(text).passed===false)abort.abort();}).catch(()=>{});},100);
    let beforeIdleKill: {lastInputAt:number;killAt:number;elapsedMs:number;beforeDeadline:boolean}|undefined;
    const restart = role === 'main' || role.startsWith('pending_') ? setInterval(() => {
      if (checking || restartRequested) return; checking = true;
      void (async () => {
        try {
          await readFile(join(root, `${role}-ready-for-restart`), 'utf8');
          const recorded = JSON.parse(await readFile(join(root, `${role}.json`), 'utf8'));
          if (recorded.passed === true) { if(role==='pending_idle'){const lastInputAt=recorded.checks?.interruptedWhileBlocked?.probe?.lastInputAt;const killAt=Date.now();beforeIdleKill={lastInputAt,killAt,elapsedMs:killAt-lastInputAt,beforeDeadline:Number.isFinite(lastInputAt)&&killAt-lastInputAt>=0&&killAt-lastInputAt<2000};} restartRequested = true; abort.abort(); }
        } catch { /* checkpoint is not ready */ } finally { checking = false; }
      })();
    }, role==='pending_idle'?10:100) : undefined;
    const command=env['INSRC_CODE_BIN'] ?? '/usr/share/code/code';
    const args=['--no-sandbox', '--ozone-platform=x11', '--force-device-scale-factor=1', '--log=trace', `--remote-debugging-port=${port}`, '--disable-gpu', '--new-window', '--skip-welcome', '--skip-release-notes', '--disable-extensions', `--user-data-dir=${data}`, `--extensions-dir=${join(root, role, 'extensions')}`, `--extensionDevelopmentPath=${extension}`, `--extensionTestsPath=${join(out, 'fixture.cjs')}`, ...(options.workspace ? [join(root, 'workspace')] : [])];
    const launch=env['INSRC_NATIVE_OWNED_CODE']==='1'
      ? (await startScratchOwnedProcess(command,args,{cwd:process.cwd(),env,timeoutMs:options.timeoutMs??180000,signal:abort.signal,log:join(root,role,'code.log')})).result
      : runInProcessGroup(command,args,{env,timeoutMs:options.timeoutMs??180000,signal:abort.signal});
    const result=await launch.finally(()=>{clearInterval(restart);clearInterval(failed);});
    const evidence = JSON.parse(await readFile(join(root, `${role}.json`), 'utf8').catch(() => JSON.stringify({ passed: false, error: 'No native evidence' })));
    const trace: string[] = [];
    for (const stamp of await readdir(join(data, 'logs')).catch(() => [])) { const text = await readFile(join(data, 'logs', stamp, 'window1', 'renderer.log'), 'utf8').catch(() => ''); trace.push(...text.split('\n').filter(line => /Command 'undo'|Command 'redo'/.test(line))); }
    return { ...evidence, fixtureVariant: candidateVariant ? 'focus-contract-candidate' : 'production-or-explicit-builder', runtimeAssets, retainedRoot: root, beforeIdleKill, intentionalRestartCrash: restartRequested && result.aborted === true, commandTrace: trace, exitCode: result.exitCode, timedOut: result.timedOut, ...('disposal' in result?{disposal:result.disposal,evidenceError:result.evidenceError}:{}), output: (result.stdout + result.stderr).slice(-4000) };
  } };
}
