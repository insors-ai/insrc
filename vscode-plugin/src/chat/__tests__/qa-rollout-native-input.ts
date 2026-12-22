/** Preapproval native test input. No passing proof or approval label is accepted. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { cp, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';
import { discoverQaRuntimeLayout } from '../qa-runtime-layout.js';
import { qaRuntimeClosureHash } from '../qa-runtime-preparation.js';
import { qaReleasePayload, qaReleaseSources } from '../qa-release-files.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { openQaCandidatePolicy } from '../qa-release-policy.js';
import { readQaCandidateDomain } from '../qa-candidate-domain.js';
import { readQaVerifiedGeneration } from '../qa-generation-selection.js';
import type { qaMigratedQueueFixture } from './qa-migrated-queue-fixture.js';
import type { ProviderId } from '../cli-adapter.js';
import type { QaInstalledTuple } from '../qa-authoring-readiness.js';
export const rolloutSelections = {
  claude: { model: 'claude-sonnet-5-5', effort: 'high' },
  codex: { model: 'gpt-6.1-sol', effort: 'high' },
  vibe: { model: 'zai-glm-5-3', effort: 'high' },
} as const;
export function rolloutPayloadRoot(): string {
  const path = process.env['INSRC_QA_ROLLOUT_PAYLOAD'];
  if (!path || realpathSync(path) !== path || !lstatSync(path).isDirectory() || lstatSync(path).uid !== process.getuid?.()) throw Error('Actual extracted candidate payload is required');
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'insrc-vscode'); assert.equal(pkg.main, './out/extension.js');
  assert.ok(lstatSync(join(path, 'out/extension.js')).isFile()); return path;
}
export async function measureQaRolloutInput(provider: Exclude<ProviderId,'ollama'>, sources: Readonly<Record<string,string>>, workspaceRoot: string, repo = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)))) {
  const payload = rolloutPayloadRoot(), before = await qaReleasePayload(payload);
  const layout = await discoverQaRuntimeLayout(provider), domains = Object.values(layout.artifacts), artifactHashes: Record<string,string> = {};
  for (const [name, artifact] of Object.entries(layout.artifacts)) artifactHashes[name] = await qaRuntimeClosureHash(artifact.path, artifact.kind, domains);
  // Hash the complete native closure before asking this actual installed CLI
  // for a version. The retained helper owns and joins the whole version group.
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 20000); let version = '';
  try {
    const result = await runInProcessGroup(layout.artifacts['executable']!.path, [...layout.argsPrefix, '--version'], {
      mode: 'activity', signal: abort.signal, cwd: workspaceRoot, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      async onStdoutChunk(bytes) { if (Buffer.byteLength(version) + bytes.length > 8192) throw Error('Native version output exceeds bound'); version += bytes.toString('utf8'); },
    });
    assert.equal(result.exitCode, 0); assert.ok(!result.aborted); assert.ok(!result.spawnError); assert.ok(version.trim());
  } finally { clearTimeout(timer); }
  for (const [name, artifact] of Object.entries(layout.artifacts)) assert.equal(await qaRuntimeClosureHash(artifact.path, artifact.kind, domains), artifactHashes[name], 'installed runtime changed during native version probe');
  const selection = rolloutSelections[provider], tuples: QaInstalledTuple[] = ['auto','manual'].map(permissionMode => ({ provider, binaryPath: layout.binaryPath, version: version.trim(), artifactHashes, runConfig: selection, permissionMode: permissionMode as 'auto'|'manual' }));
  const sourceFiles = await qaReleaseSources(repo, Object.keys(sources));
  assert.ok(sourceFiles.every(file => sources[file.path] === file.sha256));
  const actualCode = JSON.parse(readFileSync('/usr/share/code/resources/app/package.json', 'utf8')).version as string;
  const trial = { version: 1 as const, kind: 'candidate-trial' as const, sources: sourceFiles, payload: before,
    runtimes: tuples.map(tuple => ({ tuple, environment: { platform: process.platform, arch: process.arch, node: process.versions.node, vscode: actualCode } })) };
  return { layout, tuples, trial, async verifyFinalArtifacts(){
    assert.equal(qaMetadataHash(await qaReleasePayload(payload)),qaMetadataHash(before));
    for(const [name,a]of Object.entries(layout.artifacts))assert.equal(await qaRuntimeClosureHash(a.path,a.kind,domains),artifactHashes[name]);
  }, evidence: { trialHash: qaMetadataHash(trial), payloadHash: qaMetadataHash(before), sourceHash: qaMetadataHash(sourceFiles), selected: selection, tuples,
    harnessNode: process.versions.node, installedCode: actualCode,
    installedCodeBinarySha256: createHash('sha256').update(readFileSync('/usr/share/code/code')).digest('hex'), codeRuntimeQualification: 'pending-installed-Code-task', humanApprovalClaim: false } };
}

/** Candidate authority stays in the process that genuinely created the generation. */
export async function prepareQaRolloutPolicy(f: Awaited<ReturnType<typeof qaMigratedQueueFixture>>, provider: Exclude<ProviderId,'ollama'>, sources: Readonly<Record<string,string>>) {
  const measured = await measureQaRolloutInput(provider, sources, f.workspaceRoot), payload = rolloutPayloadRoot(), roots = readQaCandidateDomain(f.domain);
  for (const name of await readdir(payload)) await cp(join(payload,name),join(roots.payloadRoot,name),{recursive:true,errorOnExist:true,force:false});
  assert.equal(qaMetadataHash(await qaReleasePayload(roots.payloadRoot)),qaMetadataHash(measured.trial.payload));
  const policy = await openQaCandidatePolicy(f.domain,f.source.stage.generation,measured.trial,measured.evidence.installedCode);
  assert.equal(policy.kind,'candidate');assert.deepEqual(policy.policy.qualifications(),[],'candidate invents neither approval nor passing qualification');
  return {...measured,policy,roots,evidence:{...measured.evidence,fixtureGeneration:readQaVerifiedGeneration(f.generation).generationId},async verifyFinalArtifacts(){
    await measured.verifyFinalArtifacts();assert.equal(qaMetadataHash(await qaReleasePayload(roots.payloadRoot)),qaMetadataHash(measured.trial.payload));
  }};
}
