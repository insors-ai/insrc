import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { controlBinding } from '../out/installer/native.js';
import { flushDirectory, flushFile } from '../out/installer/durability.js';
import { canonicalJson, digest } from '../out/installer/release-descriptor.js';
import { assertPrivateCandidateOutput, assertPrivateCandidateWriter } from './stage-installer-candidate.mjs';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { assertPromotionEvidence, readPromotionRecord, verifyPromotionEvidence } from './installer-promotion-evidence.mjs';
import { verifyCandidateInventory, verifiedCandidateContent } from './installer-qualification-candidate.mjs';
import { verifyNativeProducer } from './run-exact-installer-qualification.mjs';
import { isContainedPath } from './installer-payload.mjs';
import { packageControlBinding } from './package-installer-control.mjs';

async function present(path) {
  try { await lstat(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function verifyExport(directory, files) {
  await assertPrivateCandidateOutput(directory);
  const entries = await readdir(directory);
  if (entries.length !== files.size) throw new Error('Immutable publication file set differs');
  for (const [name, expected] of files) {
    const actual = await describeQualificationEvidence(directory, name, { singleLink: true });
    if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256) throw new Error('Immutable publication file differs: ' + name);
  }
}

/** Commit one private prepared directory with exact checks on retry. */
export async function commitInstallerPublication(run, scope, { parent, stage, destination, files, reverify }) {
  if (dirname(stage) !== parent || dirname(destination) !== parent || !basename(stage).startsWith('.installer-promotion-')) {
    throw new Error('Publication destinations must belong to the same private owner directory');
  }
  await assertPrivateCandidateOutput(parent);
  const binding = controlBinding();
  const owner = binding.acquire(join(parent, '.installer-promotion.lock'));
  try {
    run.assertOwner();
    await reverify();
    if (scope.stopped) throw new Error('Installer promotion was interrupted');
    if (await present(destination)) {
      await verifyExport(destination, files);
      flushDirectory(parent);
      return 'existing';
    }
    await verifyExport(stage, files);
    for (const name of files.keys()) flushFile(join(stage, name));
    flushDirectory(stage);
    await assertPrivateCandidateOutput(parent);
    run.assertOwner();
    if (scope.stopped) throw new Error('Installer promotion was interrupted');
    binding.publishDirectory(owner, stage, destination);
    flushDirectory(parent);
    return 'published';
  } finally {
    try { binding.close(owner); }
    catch (cause) { throw Object.assign(new Error('Installer promotion owner closure is uncertain', { cause }), { code: 'resource-close-uncertain' }); }
  }
}

export async function promoteInstallerCandidate(run, scope, config) {
  assertPrivateCandidateWriter(run);
  if (config.qualification !== undefined || !config.authority || typeof config.candidateRoot !== 'string' || typeof config.outputDirectory !== 'string') {
    throw new Error('Promotion requires a staged exact candidate, retained phase directories and a GitHub release authority');
  }
  const candidateRoot = await realpath(config.candidateRoot);
  if (candidateRoot !== resolve(config.candidateRoot)) throw new Error('Candidate directory is aliased');
  await assertPrivateCandidateOutput(candidateRoot);
  const { value: sealed } = await readPromotionRecord(candidateRoot, 'candidate.json');
  if (sealed?.target?.os !== process.platform || sealed?.target?.arch !== process.arch || process.platform === 'win32') {
    throw new Error('Promotion is deferred or must run on its exact native target');
  }
  const inventory = await verifyCandidateInventory(candidateRoot, sealed);
  const { assertCommittedSource } = await import('./package-installer.mjs');
  await assertCommittedSource(run, scope, inventory.successor.sourceCommit, ['vscode-plugin', 'jetbrains-plugin']);
  await verifyNativeProducer(run.root, candidateRoot, inventory);
  const proof = await verifyPromotionEvidence(run, inventory, config.phases);
  const { launcherAdmission, publicationPrefix, readInstallerPublication } = await import('../out/installer/release-publication.js');
  const { parseQualificationReleaseContent } = await import('../out/installer/release-descriptor.js');
  const staged = await readPromotionRecord(candidateRoot, 'release.json');
  const content = parseQualificationReleaseContent(staged.value, { target: inventory.target, predecessorId: inventory.predecessor.releaseId });
  const { manifests, bundles } = await verifiedCandidateContent(inventory);
  if (!isDeepStrictEqual(content.manifest, manifests.get('successor')) || content.inventorySha256 !== bundles.get('successor').inventorySha256) {
    throw new Error('Promotion descriptor differs from the sealed successor');
  }
  const { artifacts, target } = inventory;
  for (const [asset, role] of [[content.payload, 'successorBundle'], [content.bootstrap, 'bootstrap'], [content.native, 'nativeBinding']]) {
    if (asset.bytes !== artifacts[role].bytes || asset.sha256 !== artifacts[role].sha256) throw new Error('Promotion content differs from the sealed ' + role);
  }
  const { repository, tag } = config.authority;
  const identity = ({ bytes, sha256 }) => ({ bytes, sha256 });
  const publication = readInstallerPublication({ schemaVersion: 4, kind: 'installer-publication', repository, tag,
    candidateSha256: inventory.candidateSha256, content, contentSha256: digest(canonicalJson(content)), phases: proof.phases,
    assets: { launcher: identity(artifacts.launcher), vscode: identity(artifacts.vscode), jetbrains: identity(artifacts.jetbrains) },
  }, { repository, tag, target });
  let parent = resolve(config.outputDirectory);
  if (isContainedPath(run.root, parent) || isContainedPath(candidateRoot, parent)) throw new Error('Promotion output overlaps frozen input');
  await mkdir(parent, { recursive: true, mode: 0o700 });
  parent = await realpath(parent);
  if (isContainedPath(run.root, parent) || isContainedPath(candidateRoot, parent)) throw new Error('Promotion output aliases frozen input');
  await assertPrivateCandidateOutput(parent);
  const prefix = publicationPrefix(inventory.successor.releaseId, target);
  const destination = join(parent, prefix);
  const stage = await mkdtemp(join(parent, '.installer-promotion-'));
  const files = new Map();
  let retain = false;
  try {
    for (const [suffix, role] of [['.zip', 'successorBundle'], ['.bootstrap.mjs', 'bootstrap'], ['.control.node', 'nativeBinding'],
      ['.install.sh', 'launcher'], ['.vsix', 'vscode'], ['.jetbrains.zip', 'jetbrains']]) {
      const reference = artifacts[role], name = prefix + suffix;
      const source = join(candidateRoot, reference.path), output = join(stage, name);
      if (role === 'nativeBinding') await packageControlBinding({ source, destination: output, inventory, proof, run });
      else await copyFile(source, output, constants.COPYFILE_EXCL);
      files.set(name, identity(reference));
    }
    async function write(name, content) {
      const bytes = Buffer.from(content, 'utf8');
      await writeFile(join(stage, name), bytes, { flag: 'wx', mode: 0o600 });
      files.set(name, { bytes: bytes.length, sha256: digest(bytes) });
    }
    await write(prefix + '.release.json', canonicalJson(publication) + '\n');
    await write(prefix + '.launch-authority', launcherAdmission(publication));
    await write('github-assets.json', canonicalJson({ publication: 'qualified', files: [...files.keys()] }) + '\n');
    const outcome = await commitInstallerPublication(run, scope, { parent, stage, destination, files, async reverify() {
      assertPromotionEvidence(run, inventory, proof);
      await verifiedCandidateContent(inventory);
      const current = await readPromotionRecord(candidateRoot, 'release.json');
      if (!isDeepStrictEqual(current.reference, staged.reference)) throw new Error('Promotion content changed under the writer');
      const reread = await verifyPromotionEvidence(run, inventory, config.phases);
      if (!isDeepStrictEqual(reread.phases, proof.phases)) throw new Error('Qualification evidence changed under the writer');
    } });
    return { directory: destination, publication, outcome };
  } catch (error) {
    retain = error.code === 'resource-close-uncertain' || error.code === 'candidate-publish-uncertain';
    throw error;
  } finally {
    if (!retain && await present(stage)) await rm(stage, { recursive: true });
  }
}
