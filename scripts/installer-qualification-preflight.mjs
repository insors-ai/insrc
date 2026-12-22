import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, readFile, realpath, statfs } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { verifySlowGuestQualificationTiming, verifyUsbMacosQualificationTiming } from './installer-qualification-timing.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const sha256 = /^[a-f0-9]{64}$/;

async function statIfPresent(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export async function canonicalQualificationPath(path) {
  if (!isAbsolute(path) || resolve(path) !== path) throw new Error(`Expected an absolute normalized qualification path: ${path}`);
  if (await statIfPresent(path)) return realpath(path);
  const parent = dirname(path);
  if (parent === path) throw new Error(`Qualification path root does not exist: ${path}`);
  return join(await canonicalQualificationPath(parent), basename(path));
}

function isWithin(root, path) {
  const suffix = relative(root, path);
  return suffix !== '..' && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
}

/** Observe only the protected installation's metadata and controller selection, never its stores. */
export async function snapshotQualificationHost({ home, endpoint }) {
  const controller = join(home, 'install', 'controller.json');
  const records = [];
  for (const path of [home, endpoint, controller]) {
    const stat = await statIfPresent(path);
    records.push(stat ? { path, canonical: await realpath(path), device: stat.dev, inode: stat.ino, mode: stat.mode,
      controller: path === controller && stat.isFile() ? digest(await readFile(path)) : undefined } : { path, missing: true });
  }
  return digest(JSON.stringify(records));
}

/** Verify the planner's target and candidate expectations against the admitted guest inputs. */
export async function preflightInstallerQualification({ root, installation, protectedInstallation, evidenceRoot, scratchRoot = root,
  expectedEnvironment, environment, expectedRuntime, runtime, artifacts, java, minimumFreeBytes, previousActorsClosed,
  usbMacosTiming, slowGuestTiming, readVerifiedArtifacts, manual = false }) {
  if (previousActorsClosed !== true) throw new Error('Previous qualification fixture ownership is unresolved');
  const workspace = await realpath(root);
  const protectedHome = await canonicalQualificationPath(protectedInstallation.home);
  const protectedEndpoint = await canonicalQualificationPath(protectedInstallation.endpoint);
  const defaultHome = await canonicalQualificationPath(join(homedir(), '.insrc'));
  if ([protectedHome, defaultHome].some(path => isWithin(path, workspace) || isWithin(workspace, path))
    || isWithin(workspace, protectedEndpoint)) {
    throw new Error('Qualification root overlaps the protected host installation');
  }
  const [home, evidenceDirectory, scratchDirectory] = await Promise.all([
    canonicalQualificationPath(installation.home), realpath(evidenceRoot), realpath(scratchRoot),
  ]);
  if (!isWithin(workspace, home) || home === workspace
    || !isWithin(workspace, evidenceDirectory) || evidenceDirectory === workspace
    || isWithin(home, evidenceDirectory) || isWithin(evidenceDirectory, home)) {
    throw new Error('Qualification home and evidence must be owned descendants of the fixture root');
  }
  if (!isWithin(workspace, scratchDirectory) || isWithin(home, scratchDirectory) || isWithin(evidenceDirectory, scratchDirectory)) {
    throw new Error('Qualification scratch must be in the fixture root, outside the installation and evidence directories');
  }
  // Daemon IPC resolves daemon.sock from the INSRC_HOME supplied to the coordinator.
  // Inspect that exact directory entry, including a symlink or other non-socket occupant.
  const endpoint = join(home, 'daemon.sock');
  if (installation.endpoint !== join(installation.home, 'daemon.sock')) {
    throw new Error('Qualification endpoint must be daemon.sock in the selected installation home');
  }
  if (await statIfPresent(endpoint)) throw new Error('Qualification endpoint is already occupied');
  const { baseline, ...expectedObservation } = expectedEnvironment;
  if (typeof baseline !== 'string' || !baseline.trim() || !isDeepStrictEqual(environment, expectedObservation) || environment.platform !== process.platform
    || environment.processArchitecture !== process.arch) throw new Error('Native qualification baseline mismatch');
  if (!isDeepStrictEqual(runtime, expectedRuntime) || !runtime?.nodeVersion?.startsWith('22.')
    || runtime.nodeVersion !== process.versions.node || runtime.abi !== process.versions.modules
    || !runtime.npmVersion || !sha256.test(runtime.sha256)) {
    throw new Error('Qualification runtime provenance mismatch');
  }
  const timing = slowGuestTiming
    ? verifySlowGuestQualificationTiming({ ...slowGuestTiming, platform: environment.platform })
    : usbMacosTiming && verifyUsbMacosQualificationTiming({ ...usbMacosTiming, platform: environment.platform });
  if (timing && environment.profile !== timing.profile) throw new Error('Qualification environment profile mismatch');
  if (!Number.isSafeInteger(minimumFreeBytes) || minimumFreeBytes <= 0) throw new Error('Expected a positive qualification space reserve');
  const freeBytes = {};
  for (const path of new Set([workspace, scratchDirectory, evidenceDirectory])) {
    const capacity = await statfs(path);
    freeBytes[path] = capacity.bsize * capacity.bavail;
    if (freeBytes[path] < minimumFreeBytes) throw new Error(`Insufficient qualification headroom at ${path}`);
  }
  let verifiedJava;
  if (!manual) {
    if (!java?.version || !isAbsolute(java.executable)) throw new Error('Qualified IDE Java executable and version are required');
    const javaPath = await realpath(java.executable);
    await access(javaPath, constants.X_OK);
    if (!(await lstat(javaPath)).isFile()) throw new Error('Qualified IDE Java path must resolve to a regular executable');
    verifiedJava = { executable: javaPath, version: java.version };
  }
  const verified = readVerifiedArtifacts ? await readVerifiedArtifacts() : [];
  if (!readVerifiedArtifacts) {
    if (!Array.isArray(artifacts) || artifacts.length === 0) throw new Error('Expected verified candidate artifacts');
    for (const reference of artifacts) {
      const observed = await describeQualificationEvidence(workspace, reference.path);
      if (!isDeepStrictEqual(observed, reference)) throw new Error(`Qualification prerequisite digest or size mismatch: ${reference.path}`);
      verified.push(observed);
    }
  }
  if (!verified.length) throw new Error('Expected verified candidate artifacts');
  return { baseline, environment, runtime, ...(verifiedJava && { java: verifiedJava }), artifacts: verified,
    home, endpoint, evidenceDirectory, scratchDirectory, freeBytes, timing, hostBefore: await snapshotQualificationHost(protectedInstallation) };
}
