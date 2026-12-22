/** Real installed VSIX in disposable native stores; no production approval. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, readdir, symlink, cp } from 'node:fs/promises';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { build } from 'esbuild';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { qaReleasePayload, qaReleaseProductSources } from '../qa-release-files.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { openQaCandidatePolicy, openQaInstalledPolicy } from '../qa-release-policy.js';
import { qaCandidateTrialAllows, readQaCandidateDomain } from '../qa-candidate-domain.js';

const native = process.env['INSRC_QA_CUTOVER_NAMESPACE'] === '1';
const enabled = process.env['INSRC_NATIVE_VSCODE_TESTS'] === '1' && !!process.env['INSRC_QA_INSTALLED_VSIX'] && !!process.env['INSRC_QA_INSTALLED_BINDING'];
const cases = [
  ['Isolated real installed Code candidate restores migrated chats and explicit holds through restart', 'native migrated host restart'],
  ['VSIX product manifest and candidate authority cannot activate production', 'native installed payload boundary'],
] as const;
const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const evidenceRoot = 'docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T18';
if (!native) {
  for (const [title, inner] of cases) test(title, { skip: !enabled }, () => {
    const run = runNativeQualificationFile(fileURLToPath(import.meta.url), inner);
    assert.equal(run.result.status, 0, run.result.stdout + run.result.stderr);
    assert.equal(run.closure?.rootExitCode, 0); assert.equal(run.closure?.waitpidECHILD, true);
    assert.match(run.result.stdout, /^# tests 1$/m); assert.match(run.result.stdout, /^# pass 1$/m);
    assert.match(run.result.stdout, /^# skipped 0$/m); assert.match(run.result.stdout, /^# cancelled 0$/m);
    return mkdir(evidenceRoot, { recursive: true }).then(() => writeFile(join(evidenceRoot, 'outer-' + randomUUID() + '.json'), JSON.stringify({ title, closure: run.closure, ownerReport: run.ownerReport, budgets: run.budgets }, null, 2) + '\n'));
  });
} else {
  async function prepare() {
    const sources = await qaReleaseProductSources(process.cwd());
    const root = qaNativeTemp('installed-host-');
    const qaDraft = 'Canonical Q&A draft retained through installed restart 日本語';
    const f = await qaOutcomeFixture({ migrated: true, resolve: false, request: { version: 1, id: 'InstalledDraft', title: 'Persisted questions', questions: [{ id: 'note', type: 'text', title: 'Saved answer', prompt: 'Retain this draft', required: false }] }, draftAnswers: [{ questionId: 'note', value: { type: 'text', text: qaDraft } }] });
    const chat = f.sessions.get('chat'); assert.ok(chat); chat.title = 'Persisted Q&A draft'; f.sessions.save(chat);
    const data = join(root, 'user-data'), extensions = join(root, 'extensions'), home = join(root, 'private-home');
    await mkdir(join(data, 'User/globalStorage'), { recursive: true, mode: 0o700 }); await mkdir(extensions); await mkdir(home);
    await symlink(f.source.input.insrcHome, join(home, '.insrc')); await symlink(f.globalStorageRoot, join(data, 'User/globalStorage/insors.insrc-vscode'));
    await writeFile(join(data, 'User/settings.json'), JSON.stringify({ 'insrc.chat.enabled': true, 'chat.disableAIFeatures': true, 'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'update.mode': 'none', 'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'workbench.colorTheme': 'Default Dark Modern' }));
    const env = { ...process.env, HOME: home }; delete env['VSCODE_IPC_HOOK_CLI']; delete env['ELECTRON_RUN_AS_NODE'];
    const vsix = process.env['INSRC_QA_INSTALLED_VSIX']!;
    const packageBinding = JSON.parse(await readFile(process.env['INSRC_QA_INSTALLED_BINDING']!, 'utf8'));
    assert.equal(packageBinding.complete, true);
    assert.equal(packageBinding.vsixSha256, sha(readFileSync(vsix)), 'use the exact artifact built from the frozen sources');
    assert.equal(qaMetadataHash(packageBinding.sources), qaMetadataHash(sources), 'packaging inputs must still equal the complete current source/generator inventory');
    const install = await runInProcessGroup('/usr/bin/code', ['--user-data-dir=' + data, '--extensions-dir=' + extensions, '--install-extension', vsix], { cwd: root, env, timeoutMs: 60_000 });
    assert.equal(install.exitCode, 0, install.stderr); assert.equal(install.timedOut, false);
    const dirs = (await readdir(extensions, { withFileTypes: true })).filter(d => d.isDirectory()); assert.equal(dirs.length, 1);
    const installed = join(extensions, dirs[0]!.name), payload = await qaReleasePayload(installed);
    assert.equal(qaMetadataHash(payload), packageBinding.payloadHash, 'the installed bytes must equal the complete packaged application manifest');
    assert.ok(payload.some(p => p.path === '.vsixmanifest'), 'actual installed manifest is part of the full payload');
    const { paths } = readQaVerifiedGeneration(f.generation);
    const plan = { root, data, extensions, home, installed, input: { ...f.source.input }, paths, codeExecutableSha256: sha(readFileSync('/usr/share/code/code')),
      generationId: readQaVerifiedGeneration(f.generation).generationId, queueIdentity: { dev: lstatSync(f.path).dev, ino: lstatSync(f.path).ino }, sourceHead: f.source.head,
      initialQueueMessages: Number(f.raw.prepare('SELECT COUNT(*) n FROM messages').get()?.['n']),
      sourceHeadSha256: sha(readFileSync(f.source.head)), originalAttachmentSha256: sha(readFileSync(f.source.asset)), vsix, vsixSha256: sha(readFileSync(vsix)), payloadHash: qaMetadataHash(payload), qaDraft, qaChatTitle: chat.title,
      sources, sourceHash: qaMetadataHash(sources), packageBinding,
      nativeTuples: JSON.parse(await readFile('docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T17-NATIVE-EVIDENCE.json', 'utf8')).tuples };
    for (const file of payload) if (file.path.startsWith('assets/')) {
      assert.equal(sha(await readFile(join(installed, file.path))), sha(await readFile(join(process.cwd(), 'vscode-plugin', file.path))), 'packaged generated asset must match current generator output: ' + file.path);
    }
    await writeFile(join(root, 'plan.json'), JSON.stringify(plan, null, 2) + '\n', { mode: 0o600 });
    return { root, f, data, extensions, home, env, installed, payload, plan };
  }
  test(cases[0][1], async () => {
    assert.ok(process.env['DISPLAY'] || process.platform !== 'linux', 'A real native display is required');
    const p = await prepare(), helper = join(p.root, 'test-extension'); await mkdir(helper);
    const entry = fileURLToPath(new URL('./qa-installed-host-fixture.ts', import.meta.url));
    const { pluginLogger } = await import('../../../esbuild.mjs');
    await build({ entryPoints: [entry], outfile: join(helper, 'fixture.cjs'), bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['vscode'], plugins: [pluginLogger],
      define: { 'import.meta.url': 'import_meta_url' }, banner: { js: "const import_meta_url = require('url').pathToFileURL(__filename).href;" }, logLevel: 'silent' });
    await writeFile(join(helper, 'package.json'), JSON.stringify({ name: 'qa-installed-probe', publisher: 'insrc-test', version: '0.0.1', engines: { vscode: '^1.141.0' }, main: './fixture.cjs', activationEvents: [] }));
    const observations = [];
    try {
      for (const phase of ['first', 'restart']) {
        if (phase === 'restart') { const file = join(p.data, 'User/settings.json'), settings = JSON.parse(await readFile(file, 'utf8')); settings['workbench.colorTheme'] = 'Default Light Modern'; await writeFile(file, JSON.stringify(settings)); }
        const port = await new Promise<number>((resolve, reject) => { const s = createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(); if (!a || typeof a === 'string') reject(Error('No owned debug port')); else resolve(a.port); }); });
        const result = await runInProcessGroup('/usr/share/code/code', ['--no-sandbox', '--ozone-platform=x11', '--disable-gpu', '--new-window', '--skip-welcome', '--skip-release-notes', '--remote-debugging-port=' + port, '--user-data-dir=' + p.data, '--extensions-dir=' + p.extensions, '--extensionDevelopmentPath=' + helper, '--extensionTestsPath=' + join(helper, 'fixture.cjs'), p.f.workspaceRoot],
          { cwd: p.root, env: { ...p.env, INSRC_QA_INSTALLED_PLAN: join(p.root, 'plan.json'), INSRC_QA_INSTALLED_PHASE: phase, INSRC_NATIVE_DEBUG_PORT: String(port) }, timeoutMs: 180_000 });
        const record = JSON.parse(await readFile(join(p.root, phase + '.json'), 'utf8').catch(() => '{"passed":false,"reason":"no installed host evidence"}'));
        assert.equal(result.timedOut, false, JSON.stringify(record)); assert.equal(result.exitCode, 0, JSON.stringify(record) + result.stderr.slice(-2000)); assert.equal(record.passed, true, JSON.stringify(record)); observations.push(record);
        assert.equal(qaMetadataHash(await qaReleasePayload(p.installed)), p.plan.payloadHash, 'installed bytes stay fixed through both real hosts');
        assert.equal(sha(readFileSync(p.f.source.head)), p.plan.sourceHeadSha256);
        assert.equal(qaMetadataHash(await qaReleaseProductSources(process.cwd())), p.plan.sourceHash, 'any product/source/generator drift invalidates installed qualification');
      }
      const e = join(evidenceRoot, 'installed-' + randomUUID()); await mkdir(e, { recursive: true });
      for (const phase of ['first', 'restart']) for (const suffix of ['.json', '.png']) await cp(join(p.root, phase + suffix), join(e, phase + suffix));
      await writeFile(join(e, 'installed.json'), JSON.stringify({ plan: p.plan, observations, payload: p.payload, productionActivation: false, retainedRoot: p.root }, null, 2) + '\n');
    } finally { p.f.close(); }
  });
  test(cases[1][1], async () => {
    const p = await prepare(); let candidate: Awaited<ReturnType<typeof openQaCandidatePolicy>> | undefined;
    try {
      const roots = readQaCandidateDomain(p.f.domain); for (const name of await readdir(p.installed)) await cp(join(p.installed, name), join(roots.payloadRoot, name), { recursive: true, errorOnExist: true, force: false });
      const recorded = JSON.parse(await readFile('docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T17-NATIVE-EVIDENCE.json', 'utf8'));
      const tuple = recorded.tuples.claude.find((t: { permissionMode: string }) => t.permissionMode === 'auto'); assert.ok(tuple);
      const version = JSON.parse(readFileSync('/usr/share/code/resources/app/package.json', 'utf8')).version;
      candidate = await openQaCandidatePolicy(p.f.domain, p.f.source.stage.generation, { version: 1, kind: 'candidate-trial', sources: p.plan.sources, payload: await qaReleasePayload(roots.payloadRoot), runtimes: [{ tuple, environment: { platform: process.platform, arch: process.arch, node: process.versions.node, vscode: version } }] }, version);
      assert.equal(candidate.kind, 'candidate'); assert.equal(candidate.policy.enabled(), true); assert.deepEqual(candidate.policy.qualifications(), []); assert.equal(qaCandidateTrialAllows(candidate.policy, p.f.legacy, tuple), true);
      let approvalReads = 0; const production = await openQaInstalledPolicy({ extensionRoot: p.installed, extensionMode: 1, vscodeVersion: version, generation: p.f.generation, readApproval: async () => { approvalReads++; throw Error('No production approval supplied'); } });
      try { assert.equal(production.kind, 'disabled'); assert.equal(production.policy.enabled(), false); assert.deepEqual(production.policy.qualifications(), []); assert.equal(approvalReads, 0); }
      finally { production.dispose(); await production.settled(); }
      assert.equal(qaMetadataHash(await qaReleaseProductSources(process.cwd())), p.plan.sourceHash);
      const dir = join(evidenceRoot, 'boundary-' + randomUUID()); await mkdir(dir, { recursive: true }); await writeFile(join(dir, 'boundary.json'), JSON.stringify({ installedRoot: p.installed, payloadHash: p.plan.payloadHash, sourceHash: p.plan.sourceHash, sources: p.plan.sources, vsixSha256: p.plan.vsixSha256, installedManifestIncluded: true, candidateEnabledOnlyInFreshPrivateGeneration: true, candidateProductionQualifications: [], installedProductionDisabled: true, humanApprovalSupplied: false, approvalReads }, null, 2) + '\n');
    } finally { candidate?.dispose(); await candidate?.settled(); p.f.close(); }
  });
}
