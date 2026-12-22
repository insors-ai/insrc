/** Loaded only through an isolated actual Code --extensionTestsPath. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { registerNativeQaMatrix } from './qa-native-provider-matrix.js';
import { rolloutSelections } from './qa-rollout-native-input.js';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { openQaPublishedGeneration } from '../qa-generation-selection.js';
import { openQaInstalledPolicy } from '../qa-release-policy.js';
import { qaReleasePayload, qaReleaseProductSources } from '../qa-release-files.js';
import { qaMetadataHash } from '../qa-origin-binding.js';

export async function run() {
  const file = process.env['INSRC_QA_CODE_PLAN']; assert.ok(file);
  const p = JSON.parse(await readFile(file, 'utf8')); assert.equal(realpathSync(dirname(file)), p.root); assert.equal(lstatSync(p.root).mode & 0o077, 0); assert.equal(lstatSync(p.root).uid, process.getuid?.());
  assert.ok(['vibe', 'claude', 'codex'].includes(p.provider));
  assert.ok(process.versions.electron); assert.equal(vscode.version, p.codeVersion);
  assert.equal(createHash('sha256').update(readFileSync('/proc/self/exe')).digest('hex'), p.codeSha256);
  assert.equal(qaMetadataHash(await qaReleaseProductSources(p.sourceRoot)), p.sourceHash); assert.equal(qaMetadataHash(await qaReleasePayload(p.payloadRoot)), p.payloadHash);
  const record: any = { passed: false, actualCodeVersion: vscode.version, node: process.versions.node, electron: process.versions.electron, platform: process.platform, arch: process.arch, executable: process.execPath, executableSha256: p.codeSha256,
    provider: p.provider, sourceHash: p.sourceHash, payloadHash: p.payloadHash, actor: 'actual-Code-extension-host', composition: 'test-only-native-components-on-verified-published-generation', productionActivated: false, humanApprovalSupplied: false, cases: [] };
  await mkdir(p.evidenceRoot, { recursive: true, mode: 0o700 });
  const save = () => writeFile(join(p.root, 'host.json'), JSON.stringify(record, null, 2) + '\n');
  try {
    // Confirm production remains disabled on the same complete installed bytes.
    const generation = await openQaPublishedGeneration(captureQaGenerationScope(p.fixtures.submitted.input));
    let reads = 0;
    const policy = await openQaInstalledPolicy({ extensionRoot: p.payloadRoot, extensionMode: vscode.ExtensionMode.Production, vscodeVersion: vscode.version, generation, readApproval: async () => { reads++; throw Error('No production approval in native qualification'); } });
    try { assert.equal(policy.kind, 'disabled'); assert.equal(policy.policy.enabled(), false); assert.deepEqual(policy.policy.qualifications(), []); assert.equal(reads, 0); }
    finally { policy.dispose(); await policy.settled(); }
    record.productionPolicyDisabled = true;
    const cases: { title: string; run: () => Promise<void> }[] = [];
    registerNativeQaMatrix(p.provider, import.meta.url, { root: p.evidenceRoot, register(title, run) { cases.push({ title, run }); }, options(name) {
      const reopened = p.fixtures[name]; assert.ok(reopened);
      return { provider: p.provider, kind: 'native', ...rolloutSelections[p.provider as keyof typeof rolloutSelections], rollout: true, purpose: name === 'independent-permission' ? 'permission' : 'qa', reopened,
        sourceRoot: p.sourceRoot, evidencePath: join(p.evidenceRoot, name + '.json') };
    } });
    assert.equal(cases.length, 2);
    for (const test of cases) { record.currentCase = test.title; await save(); await test.run(); record.cases.push({ title: test.title, passed: true }); await save(); }
    assert.equal(qaMetadataHash(await qaReleaseProductSources(p.sourceRoot)), p.sourceHash); assert.equal(qaMetadataHash(await qaReleasePayload(p.payloadRoot)), p.payloadHash);
    record.passed = true;
  } catch (e) { record.error = e instanceof Error ? { name: e.name, message: e.message, stack: e.stack } : String(e); throw e; }
  finally { await save(); }
}
