/** Actual Code actor, separate test-only composition. Production stays disabled. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, cp } from 'node:fs/promises';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';
import { qaMigratedQueueFixture } from './qa-migrated-queue-fixture.js';
import type { QaReopenedFixture } from './qa-migrated-queue-fixture.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { runNativeQualificationFile, nativeBudgets } from './qa-native-qualification-harness.js';
import { readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { qaReleaseProductSources, qaReleasePayload } from '../qa-release-files.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { rolloutPayloadRoot } from './qa-rollout-native-input.js';

const providers = ['vibe', 'claude', 'codex'] as const;
const live = process.env['INSRC_LIVE_TESTS'] === '1' && process.env['INSRC_QA_NATIVE_QUALIFY'] === '1' && process.env['INSRC_NATIVE_VSCODE_TESTS'] === '1';
const evidence = 'docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T19';
const sha = (v: Uint8Array) => createHash('sha256').update(v).digest('hex');
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const provider of providers) test('Actual extension host qualifies serial ' + provider + ' native outcomes on migrated storage', { skip: !live }, async () => {
    const previous = process.env['INSRC_QA_CODE_PROVIDER']; process.env['INSRC_QA_CODE_PROVIDER'] = provider;
    try {
      const run = runNativeQualificationFile(fileURLToPath(import.meta.url), 'native host outcomes');
      await mkdir(evidence, { recursive: true });
      await writeFile(join(evidence, 'outer-' + provider + '-' + randomUUID() + '.json'), JSON.stringify({ provider, status: run.result.status, closure: run.closure, ownerReport: run.ownerReport, budgets: run.budgets }, null, 2) + '\n');
      assert.equal(run.result.status, 0, run.result.stdout + run.result.stderr); assert.equal(run.closure?.rootExitCode, 0); assert.equal(run.closure?.waitpidECHILD, true);
      assert.match(run.result.stdout, /^# tests 1$/m); assert.match(run.result.stdout, /^# pass 1$/m); assert.match(run.result.stdout, /^# skipped 0$/m); assert.match(run.result.stdout, /^# cancelled 0$/m);
    } finally { if (previous === undefined) delete process.env['INSRC_QA_CODE_PROVIDER']; else process.env['INSRC_QA_CODE_PROVIDER'] = previous; }
  });
} else {
  test('native host outcomes', async () => {
    assert.ok(live); const provider = process.env['INSRC_QA_CODE_PROVIDER']; assert.ok(providers.some(p => p === provider));
    assert.ok(process.env['DISPLAY'], 'Actual native Code display is required');
    const root = qaNativeTemp('extension-runtime-'), fixtures: Record<string, QaReopenedFixture> = {}, sources = await qaReleaseProductSources(process.cwd());
    const bindingPath = process.env['INSRC_QA_INSTALLED_BINDING']; assert.ok(bindingPath);
    const binding = JSON.parse(await readFile(bindingPath, 'utf8')); assert.equal(binding.complete, true); assert.equal(qaMetadataHash(binding.sources), qaMetadataHash(sources));
    const payloadRoot = rolloutPayloadRoot(), payload = await qaReleasePayload(payloadRoot); assert.ok(payload.some(f => f.path === '.vsixmanifest'));
    assert.equal(qaMetadataHash(payload), binding.payloadHash, 'native matrix must use the exact complete packaged application bytes');
    // Publish all fixtures BEFORE Code exists. Reopening them later does not
    // revive birth/candidate authority, and never invokes cold cutover in Code.
    for (const name of ['submitted', 'rejected', 'cancelled', 'retry-delivery', 'skip-delivery', 'restart-session', 'cancel-request', 'independent-permission']) {
      const f = await qaMigratedQueueFixture();
      try {
        const current = readQaVerifiedGeneration(f.generation), q = lstatSync(current.paths.queuePath);
        fixtures[name] = { dir: f.dir, input: { ...f.source.input }, generationId: current.generationId, queueDev: q.dev, queueIno: q.ino };
      } finally { f.close(); }
    }
    const helper = join(root, 'test-extension'), data = join(root, 'user-data'), extensions = join(root, 'extensions');
    await mkdir(helper); await mkdir(join(data, 'User'), { recursive: true }); await mkdir(extensions);
    await writeFile(join(data, 'User/settings.json'), JSON.stringify({ 'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'update.mode': 'none', 'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off' }));
    const { pluginLogger } = await import('../../../esbuild.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('./qa-extension-runtime-fixture.ts', import.meta.url))], outfile: join(helper, 'fixture.cjs'), bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['vscode'], plugins: [pluginLogger],
      define: { 'import.meta.url': 'import_meta_url' }, banner: { js: "const import_meta_url = require('url').pathToFileURL(__filename).href;" }, logLevel: 'silent' });
    await writeFile(join(helper, 'package.json'), JSON.stringify({ name: 'qa-native-runtime', publisher: 'insrc-test', version: '0.0.1', engines: { vscode: '^1.141.0' }, main: './fixture.cjs', activationEvents: [] }));
    const codeVersion = JSON.parse(readFileSync('/usr/share/code/resources/app/package.json', 'utf8')).version;
    const plan = { version: 1, root, provider, sourceRoot: process.cwd(), sources, sourceHash: qaMetadataHash(sources), payloadRoot, payloadHash: qaMetadataHash(payload), packageBinding: binding,
      codeVersion, codeSha256: sha(readFileSync('/usr/share/code/code')), fixtures, preparedBeforeCode: Date.now(), evidenceRoot: join(root, 'native-results') };
    const planPath = join(root, 'plan.json'); await writeFile(planPath, JSON.stringify(plan), { mode: 0o600 });
    const env = { ...process.env, INSRC_QA_CODE_PLAN: planPath }; delete env['VSCODE_IPC_HOOK_CLI']; delete env['ELECTRON_RUN_AS_NODE']; delete env['NODE_TEST_CONTEXT'];
    const result = await runInProcessGroup('/usr/share/code/code', ['--no-sandbox', '--ozone-platform=x11', '--disable-gpu', '--new-window', '--skip-welcome', '--skip-release-notes', '--user-data-dir=' + data, '--extensions-dir=' + extensions, '--extensionDevelopmentPath=' + helper, '--extensionTestsPath=' + join(helper, 'fixture.cjs'), fixtures['submitted']!.input.workspaceRoot],
      { cwd: root, env, timeoutMs: nativeBudgets.observerMs * 2 });
    const observation = JSON.parse(await readFile(join(root, 'host.json'), 'utf8').catch(() => '{"passed":false,"reason":"no native host record"}'));
    assert.equal(result.timedOut, false, JSON.stringify(observation)); assert.equal(result.exitCode, 0, JSON.stringify(observation) + result.stderr.slice(-3000)); assert.equal(observation.passed, true, JSON.stringify(observation));
    assert.equal(qaMetadataHash(await qaReleaseProductSources(process.cwd())), plan.sourceHash); assert.equal(qaMetadataHash(await qaReleasePayload(payloadRoot)), plan.payloadHash);
    const retained = join(evidence, 'code-' + provider + '-' + randomUUID()); await mkdir(retained, { recursive: true });
    await cp(join(root, 'host.json'), join(retained, 'host.json')); await cp(planPath, join(retained, 'plan.json')); await cp(plan.evidenceRoot, join(retained, 'native-results'), { recursive: true });
  });
}
