import { constants } from 'node:fs';
import { copyFile, lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createCandidateInventory, verifyCandidateInventory } from './installer-qualification-candidate.mjs';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { npmEntrypoint } from './test-harness/build.mjs';
import { BUNDLE_LIMITS, digest } from '../out/installer/release-descriptor.js';
import { parseReleaseManifest } from '../out/installer/schemas.js';
import { runtimePolicy } from '../out/installer/runtime-policy.js';
import { controlBinding } from '../out/installer/native.js';

const stagedAssets = ['release.json', 'installer-assets.json', 'install.sh'];

export function assertPrivateCandidateWriter(run) {
  run.assertOwner();
  if (run.record.mode !== 'build' || !['preparing', 'mutating'].includes(run.record.phase)
    || run.runtime.version !== 'v' + runtimePolicy.nodeVersion) throw new Error('Private staging requires the pinned native build writer');
}

export async function assertPrivateCandidateOutput(directory) {
  if (await realpath(directory) !== directory || !controlBinding().safePath(directory, true, true)) {
    throw new Error('Private candidate output must be a canonical directory owned and accessible only by its user');
  }
}

async function runCommand(run, scope, command, args, cwd, env) {
  const result = await scope.start(command, args, { cwd, env, budgetMs: run.budgets.buildMs });
  if (result.code !== 0 || result.timedOut || result.interrupted || result.launchError) {
    throw new Error('Installer packaging command failed: ' + (result.log ?? command));
  }
  return result;
}

export async function stageCandidateIdePackages(run, scope, directory, target) {
  assertPrivateCandidateWriter(run);
  const targetKey = target.os + '-' + target.arch;
  const sha256 = {};
  for (const name of stagedAssets) sha256[name] = digest(await readFile(join(directory, name)));
  const admission = { schemaVersion: 1, runId: run.runId, directory: await realpath(directory), target: targetKey, sha256 };
  await writeFile(join(run.workspace, 'private-installer-assets.json'), JSON.stringify(admission) + '\n', { flag: 'wx', mode: 0o600 });

  const env = { ...run.environment(), INSRC_INSTALLER_ASSETS: directory, INSRC_INSTALLER_TARGET: targetKey, INSRC_INSTALLER_CANDIDATE: '1' };
  const vscode = join(run.root, 'vscode-plugin'), jetbrains = join(run.root, 'jetbrains-plugin');
  const npm = npmEntrypoint(env), node = run.runtime.executable;
  if (npm !== join(dirname(node), '../lib/node_modules/npm/bin/npm-cli.js')) {
    throw new Error('Private staging requires npm from the same pinned Node distribution');
  }
  const version = await runCommand(run, scope, node, [npm, '--version'], run.root, env);
  if ((await readFile(version.log, 'utf8')).trim() !== runtimePolicy.npmVersion) throw new Error('Private staging requires the Node release-owned npm');
  const vscodeVersion = JSON.parse(await readFile(join(vscode, 'package.json'), 'utf8')).version;
  const jetbrainsVersion = /^pluginVersion[ \t]*=[ \t]*([^\s]+)[ \t]*\r?$/m.exec(await readFile(join(jetbrains, 'gradle.properties'), 'utf8'))?.[1];
  if (![vscodeVersion, jetbrainsVersion].every(value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value))) {
    throw new Error('Invalid committed IDE package version');
  }

  const vsix = join(directory, 'insrc.vsix');
  await runCommand(run, scope, node, [npm, 'run', 'package', '--', '--target', targetKey, '--out', vsix], vscode, env);
  await runCommand(run, scope, node, [npm, 'run', 'verify-installer-vsix', '--', vsix], vscode, env);
  await runCommand(run, scope, join(jetbrains, 'gradlew'), ['--no-daemon', 'buildPlugin'], jetbrains, env);
  await copyFile(join(jetbrains, 'build/distributions', 'insrc-jetbrains-' + jetbrainsVersion + '.zip'), join(directory, 'insrc-jetbrains.zip'), constants.COPYFILE_EXCL);
  return { vscode: vscodeVersion, jetbrains: jetbrainsVersion };
}

async function copyPinned(directory, input, name) {
  const limit = name.endsWith('.json') ? BUNDLE_LIMITS.descriptorBytes : BUNDLE_LIMITS.compressed;
  if (!input || typeof input.file !== 'string' || !Number.isSafeInteger(input.bytes) || input.bytes <= 0 || input.bytes > limit
    || !/^[a-f0-9]{64}$/.test(input.sha256)) throw new Error('Missing independently pinned predecessor role: ' + name);
  const source = resolve(input.file);
  if (await realpath(source) !== source || !(await lstat(source)).isFile()) throw new Error('Aliased predecessor role: ' + name);
  await copyFile(source, join(directory, name), constants.COPYFILE_EXCL);
  const observed = await describeQualificationEvidence(directory, name, { singleLink: true });
  if (observed.sha256 !== input.sha256 || observed.bytes !== input.bytes) throw new Error('Predecessor role differs from its pinned bytes: ' + name);
  return observed;
}

async function writeJSON(path, content) {
  await writeFile(path, JSON.stringify(content) + '\n', { flag: 'wx', mode: 0o600 });
}

/** The predecessor component and sealed pair stay private and are discoverable only by explicit path. */
export async function finishPrivateCandidate(run, directory, config, content, versions, runtimeNode) {
  assertPrivateCandidateWriter(run);
  const reference = name => describeQualificationEvidence(directory, name, { singleLink: true });
  const endpoint = { releaseId: content.manifest.releaseId, sourceCommit: content.manifest.sourceCommit };
  await writeJSON(join(directory, 'bundle-manifest.json'), content.manifest);
  const component = {
    schemaVersion: 1, kind: 'installer-qualification-component', ...endpoint, target: content.manifest.target,
    bundle: await reference('payload.zip'), manifest: await reference('bundle-manifest.json'),
    vscode: { ...await reference('insrc.vsix'), version: versions.vscode },
    jetbrains: { ...await reference('insrc-jetbrains.zip'), version: versions.jetbrains },
  };
  if (config.stage === 'predecessor') {
    await writeJSON(join(directory, 'component.json'), component);
    return { component };
  }

  const predecessor = config.predecessor;
  const predecessorBundle = await copyPinned(directory, predecessor.bundle, 'predecessor.zip');
  const predecessorManifest = await copyPinned(directory, predecessor.manifest, 'predecessor.json');
  const prior = parseReleaseManifest(JSON.parse(await readFile(join(directory, predecessorManifest.path), 'utf8')), { target: config.target });
  if (prior.releaseId !== predecessor.releaseId || prior.sourceCommit !== predecessor.sourceCommit) throw new Error('Predecessor manifest differs from the independently selected source');
  await copyFile(config.runtimeArchive, join(directory, 'runtime.tar.gz'), constants.COPYFILE_EXCL);
  await copyFile(runtimeNode, join(directory, 'node'), constants.COPYFILE_EXCL);
  const ide = { vscode: { successor: versions.vscode }, jetbrains: { successor: versions.jetbrains } };
  const artifacts = {
    predecessorBundle, predecessorManifest, successorBundle: component.bundle, successorManifest: component.manifest,
    launcher: await reference('install.sh'), bootstrap: await reference('bootstrap.mjs'), nativeBinding: await reference('control.node'),
    runtimeArchive: await reference('runtime.tar.gz'), runtimeExecutable: await reference('node'),
    vscode: await reference('insrc.vsix'), jetbrains: await reference('insrc-jetbrains.zip'),
  };
  for (const [name, role, filename] of [['vscode', 'predecessorVscode', 'predecessor.vsix'], ['jetbrains', 'predecessorJetbrains', 'predecessor-jetbrains.zip']]) {
    if (!predecessor[name]) continue;
    artifacts[role] = await copyPinned(directory, predecessor[name], filename);
    ide[name].predecessor = predecessor[name].version;
  }
  const candidate = createCandidateInventory({
    schemaVersion: 1, kind: 'installer-qualification-candidate', target: config.target, source: config.source,
    predecessor: { releaseId: predecessor.releaseId, sourceCommit: predecessor.sourceCommit }, successor: endpoint,
    runtime: { nodeVersion: runtimePolicy.nodeVersion, npmVersion: runtimePolicy.npmVersion, abi: process.versions.modules }, ide, artifacts,
  });
  await verifyCandidateInventory(directory, candidate);
  await writeJSON(join(directory, 'candidate.json'), candidate);
  const provenance = { schemaVersion: 1, kind: 'installer-native-candidate-stage', candidateSha256: candidate.candidateSha256,
    releaseId: endpoint.releaseId, sourceCommit: endpoint.sourceCommit, target: config.target, writerRunId: run.runId };
  await writeJSON(join(directory, 'candidate-stage.json'), provenance);
  await writeJSON(join(run.workspace, 'candidate-stage.json'), provenance);
  return { candidate };
}

export async function commitPrivateStage(run, stage, destination) {
  assertPrivateCandidateWriter(run);
  await assertPrivateCandidateOutput(dirname(destination));
  await assertPrivateCandidateOutput(stage);
  const binding = controlBinding();
  const owner = binding.acquire(join(run.workspace, 'private-candidate-publish.lock'));
  try {
    run.assertOwner();
    binding.publishDirectory(owner, stage, destination);
  } finally {
    try { binding.close(owner); }
    catch (cause) { throw Object.assign(new Error('Private candidate publication lock closure is uncertain', { cause }), { code: 'resource-close-uncertain' }); }
  }
}
