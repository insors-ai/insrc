import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, link, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QA_AUTHORING_DISABLED } from '../qa-authoring-readiness.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { QA_PROOF_KINDS, QA_RELEASE_APPROVAL, QA_RELEASE_BUILD, QA_RELEASE_CANDIDATE, readQaReleaseCandidate,
  readQaReleaseApproval, qaReleaseApprovalOverlay, qaReleaseApproved } from '../qa-release-catalog.js';
import type { QaCurrentReleaseApproval } from '../qa-release-catalog.js';
import { qaReleasePayload, qaReleaseSources, qaReleaseProofs, verifyQaReleaseCandidate, qaReleaseEnvelopeBytes,
  qaReleaseProductSources, QA_RELEASE_SOURCE_FILES, QA_RELEASE_SOURCE_TREES, createQaReleaseCandidate } from '../qa-release-files.js';

/** Synthetic catalog/approval values are only pure-verifier adversarial fixtures.
 * They do not qualify a provider, pass lifecycle approval or enter production. */
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'insrc-release-')), payload = join(root, 'payload'), evidence = join(root, 'evidence'), product = join(root, 'product');
  for (const dir of [payload, evidence, product]) await mkdir(dir, { mode: 0o700 });
  const put = async (dir: string, path: string, body: string) => {
    await mkdir(join(dir, path, '..'), { recursive: true, mode: 0o700 }); await writeFile(join(dir, path), body, { mode: 0o600 });
  };
  await put(payload, 'out/extension.js', 'fixture host'); await put(payload, 'out/scratch-editor/validator.js', 'fixture generated worker');
  await put(payload, 'package.json', JSON.stringify({ main: './out/extension.js', version: 'fixture', contributes: {} }));
  await put(payload, '.vsixmanifest', '<FixtureManifest/>');
  for (const dir of QA_RELEASE_SOURCE_TREES) { await mkdir(join(product, dir), { recursive: true, mode: 0o700 }); await put(product, `${dir}/fixture.ts`, 'fixture input'); }
  for (const path of QA_RELEASE_SOURCE_FILES) await put(product, path, 'fixture build input');
  const proofs = QA_PROOF_KINDS.map(kind => ({ path: `${kind}.json`, kind }));
  for (const p of proofs) await put(evidence, p.path, JSON.stringify({ fixture: true, kind: p.kind }));
  const tuple = { provider: 'codex' as const, binaryPath: '/fixture/bin/codex', version: 'fixture',
    artifactHashes: { launcher: 'a'.repeat(64), executable: 'b'.repeat(64), 'interpreted-package': 'c'.repeat(64) },
    runConfig: { model: 'fixture-model', effort: 'high' }, permissionMode: 'manual' as const };
  const environment = { platform: process.platform, arch: process.arch, node: process.versions.node, vscode: 'fixture-vscode' };
  const qualifications = [{ tuple, environment, proofPaths: proofs.map(p => p.path) }];
  const candidate = await createQaReleaseCandidate({ product, payload, evidence }, proofs, qualifications);
  const current: QaCurrentReleaseApproval = { version: 1, buildId: QA_RELEASE_BUILD, revision: 33, contentHash: 'd'.repeat(64),
    candidateHash: qaMetadataHash(candidate), integrity: true, status: 'approved' };
  return { root, payload, evidence, product, put, proofs, tuple, environment, candidate, current,
    close: () => rm(root, { recursive: true, force: true }) };
}
test('Release catalog binds source payload evidence approval and exact native tuple', async () => {
  const f = await fixture();
  try {
    const { candidate: c, current, tuple, environment } = f, overlay = qaReleaseApprovalOverlay(c, current);
    assert.equal(QA_AUTHORING_DISABLED.enabled(), false, 'fixture data does not activate production');
    assert.ok(readQaReleaseCandidate(c)); assert.ok(readQaReleaseApproval(overlay));
    assert.ok(qaReleaseApproved(c, overlay, current, tuple, environment));
    assert.ok(qaReleaseApproved(c, overlay, { ...current, status: 'completed' }, tuple, environment));
    assert.equal(qaReleaseApproved(c, overlay, { ...current, revision: 34 }, tuple, environment), false);
    assert.equal(qaReleaseApproved(c, overlay, { ...current, contentHash: 'e'.repeat(64) }, tuple, environment), false);
    assert.equal(qaReleaseApproved(c, overlay, { ...current, integrity: false } as unknown as QaCurrentReleaseApproval, tuple, environment), false);
    assert.equal(qaReleaseApproved(c, overlay, { ...current, status: 'draft' } as unknown as QaCurrentReleaseApproval, tuple, environment), false);
    for (const bad of [{ ...tuple, version: 'changed' }, { ...tuple, binaryPath: '/other/codex' },
      { ...tuple, runConfig: { model: 'other' } }, { ...tuple, permissionMode: 'auto' as const },
      { ...tuple, artifactHashes: { ...tuple.artifactHashes, 'interpreted-package': 'e'.repeat(64) } }])
      assert.equal(qaReleaseApproved(c, overlay, current, bad, environment), false);
    for (const field of ['platform', 'arch', 'node', 'vscode']) assert.equal(qaReleaseApproved(c, overlay, current, tuple, { ...environment, [field]: 'other' }), false);
    for (const field of ['sources', 'payload', 'proofs'] as const) {
      const changed = structuredClone(c); (changed[field][0] as { sha256: string }).sha256 = 'f'.repeat(64);
      assert.equal(qaReleaseApproved(changed, overlay, current, tuple, environment), false, field);
    }
    assert.equal(readQaReleaseCandidate({ ...c, approved: true }), undefined);
    assert.equal(readQaReleaseApproval({ ...overlay, approved: true }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, qualifications: [{ ...c.qualifications[0], approved: true }] }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, qualifications: [{ ...c.qualifications[0], proofPaths: ['cli.json'] }] }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, proofs: [...c.proofs, c.proofs[0]] }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, payload: [{ ...c.payload[0], path: '../outside' }] }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, proofs: c.proofs.map(p => ({ ...p, bytes: 129 * 1024 * 1024 })) }), undefined);
    assert.equal(readQaReleaseCandidate({ ...c, retention: { ...c.retention, retirement: 'after-30-days' } }), undefined);
    assert.equal(await verifyQaReleaseCandidate(c, { payload: f.payload, sources: f.product, evidence: f.evidence }), true);
    await f.put(f.evidence, f.proofs[0]!.path, 'changed private evidence');
    assert.equal(await verifyQaReleaseCandidate(c, { payload: f.payload, evidence: f.evidence }), false);
    await f.put(f.product, 'vscode-plugin/src/fixture.ts', 'changed source');
    assert.equal(await verifyQaReleaseCandidate(c, { payload: f.payload, sources: f.product }), false);
    await f.put(f.product, 'vscode-plugin/src/fixture.ts', 'fixture input');
    assert.equal(await verifyQaReleaseCandidate(c, { payload: f.payload, sources: f.product }), true);
    await f.put(f.product, 'vscode-plugin/src/added.ts', 'previously absent source');
    assert.notEqual(qaMetadataHash(await qaReleaseProductSources(f.product)), qaMetadataHash(c.sources));
    assert.equal(await verifyQaReleaseCandidate(c, { payload: f.payload, sources: f.product }), false, 'complete input inventory catches additions');
    const manifest = qaReleaseEnvelopeBytes(c);
    assert.equal(manifest.includes('fixture input'), false); assert.equal(manifest.includes('changed private evidence'), false, 'catalog contains hashes, no raw bodies');
  } finally { await f.close(); }
});
test('Approval overlay leaves qualified application payload byte-identical', async () => {
  const f = await fixture();
  try {
    const before = await qaReleasePayload(f.payload), raw = new Map<string, Buffer>();
    for (const entry of before) raw.set(entry.path, await readFile(join(f.payload, entry.path)));
    const candidateBytes = qaReleaseEnvelopeBytes(f.candidate), overlay = qaReleaseApprovalOverlay(f.candidate, f.current);
    assert.equal(candidateBytes, qaReleaseEnvelopeBytes(readQaReleaseCandidate(JSON.parse(candidateBytes))));
    assert.equal(qaReleaseEnvelopeBytes(overlay), qaReleaseEnvelopeBytes(qaReleaseApprovalOverlay(f.candidate, f.current)));
    await f.put(f.payload, QA_RELEASE_CANDIDATE, candidateBytes); await f.put(f.payload, QA_RELEASE_APPROVAL, qaReleaseEnvelopeBytes(overlay));
    assert.deepEqual(await qaReleasePayload(f.payload), before);
    for (const [path, bytes] of raw) assert.deepEqual(await readFile(join(f.payload, path)), bytes);
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload, sources: f.product, evidence: f.evidence }), true);
    // VS Code's installation accounting is the only package.json normalization.
    const pkg = JSON.parse((await readFile(join(f.payload, 'package.json'))).toString());
    await f.put(f.payload, 'package.json', JSON.stringify({ ...pkg, __metadata: { installedTimestamp: 1797845498745, targetPlatform: 'undefined', size: 8996277 } }));
    assert.deepEqual(await qaReleasePayload(f.payload), before);
    await f.put(f.payload, 'package.json', JSON.stringify({ ...pkg, __metadata: { execute: 'malicious' } }));
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false);
    await f.put(f.payload, 'package.json', JSON.stringify({ ...pkg, main: './out/other.js' }));
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false);
    await f.put(f.payload, 'package.json', JSON.stringify(pkg));
    await f.put(f.payload, 'out/scratch-editor/validator.js', 'altered generated executable');
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false);
    await f.put(f.payload, 'out/scratch-editor/validator.js', raw.get('out/scratch-editor/validator.js')!.toString());
    await f.put(f.payload, 'qa-release/extra.js', 'unapproved extra executable');
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false);
    await rm(join(f.payload, 'qa-release/extra.js'));
    await symlink(join(f.payload, 'out/extension.js'), join(f.payload, 'out/alias.js'));
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false); await rm(join(f.payload, 'out/alias.js'));
    await link(join(f.payload, 'out/extension.js'), join(f.root, 'hardlink'));
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), false); await rm(join(f.root, 'hardlink'));
    assert.equal(await verifyQaReleaseCandidate(f.candidate, { payload: f.payload }), true);
    await chmod(f.evidence, 0o755); await assert.rejects(qaReleaseProofs(f.evidence, f.proofs), /not private/);
    await chmod(f.evidence, 0o700); await chmod(join(f.evidence, f.proofs[0]!.path), 0o644);
    await assert.rejects(qaReleaseProofs(f.evidence, f.proofs), /not private/);
    await assert.rejects(qaReleaseSources(f.product, ['../outside']), /Invalid release path/);
    await assert.rejects(qaReleaseProofs(f.evidence, Array.from({ length: 513 }, () => f.proofs[0]!)), /Invalid evidence inventory/);
  } finally { await f.close(); }
});
