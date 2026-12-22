import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';

async function statIfPresent(path) {
  try { return await lstat(path, { bigint: true }); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

const ownsDirectory = (stat, owner) => stat?.isDirectory() && stat.uid === owner;
const sameDirectory = (a, b) => b?.isDirectory() && a.dev === b.dev && a.ino === b.ino && a.uid === b.uid
  && a.birthtimeNs === b.birthtimeNs;
const changed = path => new Error('Disposable qualification workspace changed: ' + path);

export async function qualificationRetirementMarker(path) {
  const stat = await statIfPresent(path);
  if (!stat) return false;
  if (!stat.isDirectory() || await realpath(path) !== path) throw new Error('Invalid retirement marker: ' + path);
  return true;
}

export async function recordQualificationRetirement(path) {
  try { await mkdir(path, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST' || !await qualificationRetirementMarker(path)) throw error; }
}

/** Called immediately after exclusive creation, while the phase owns the directory. */
export async function captureQualificationWorkspace(path) {
  const stat = await statIfPresent(path);
  if (!ownsDirectory(stat, BigInt(process.getuid())) || await realpath(path) !== path) throw changed(path);
  return { path, device: String(stat.dev), inode: String(stat.ino), uid: String(stat.uid), created: String(stat.birthtimeNs) };
}

const emptyWorkspace = fileURLToPath(new URL('./installer-qualification-empty-workspace.py', import.meta.url));

async function runWorkspaceHelper(handle, args, stdout = 'ignore') {
  const child = spawn('/usr/bin/python3', [emptyWorkspace, ...args], { stdio: ['pipe', stdout, 'pipe', handle.fd] });
  let error = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', value => { if (error.length < 4096) error += value.slice(0, 4096 - error.length); });
  try {
    const [code] = await once(child, 'close');
    if (code !== 0) throw new Error('Qualification workspace disposal failed: ' + error.trim());
  } finally { child.stdin.destroy(); }
}

async function withOwnedDirectory(workspace, operation) {
  const { path } = workspace;
  const parent = dirname(path);
  const owner = BigInt(process.getuid());
  if (await realpath(parent) !== parent) throw changed(path);
  if (process.platform === 'linux') {
    // A bind mount can have the same device number as its mount point.
    const mounts = await readFile('/proc/self/mountinfo', 'utf8');
    for (const line of mounts.trim().split('\n')) {
      const mount = line.split(' ')[4].replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8)));
      if (mount === path || mount.startsWith(path + '/')) {
        throw new Error('Mounted filesystem in disposable qualification workspace: ' + mount);
      }
    }
  }
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
    .catch(error => {
      if (error.code === 'ENOENT') throw new Error('Disposable qualification workspace is missing without removal proof: ' + path);
      throw error;
    });
  try {
    const stat = await handle.stat({ bigint: true });
    if (!ownsDirectory(stat, owner) || String(stat.uid) !== workspace.uid || String(stat.dev) !== workspace.device
      || String(stat.ino) !== workspace.inode || String(stat.birthtimeNs) !== workspace.created
      || !sameDirectory(stat, await statIfPresent(path))) throw changed(path);
    await operation(handle);
    if (!sameDirectory(stat, await statIfPresent(path))) throw changed(path);
  } finally { await handle.close(); }
}

/** Retain metadata for the entries present at verified closure without reading build payloads. */
export async function snapshotQualificationWorkspace(workspace, evidenceRoot) {
  return snapshotInventory(workspace, evidenceRoot, 'exact-disposable-workspace.json', ['--snapshot']);
}

export function qualificationOllamaFileIdentity(stat) {
  if (!stat.isFile() || stat.nlink !== 1n || stat.uid !== BigInt(process.getuid()) || (stat.mode & 0o077n)) {
    throw new Error('Qualification Ollama evidence is not a private regular file');
  }
  return [stat.dev, stat.ino, stat.uid, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs, stat.nlink].map(String);
}

export async function snapshotQualificationOllama(workspace, evidenceRoot, name, verifiedFiles) {
  return snapshotInventory(workspace, evidenceRoot, name,
    ['--snapshot-ollama', ...Array.from(verifiedFiles, entry => JSON.stringify(entry))]);
}

async function snapshotInventory(workspace, evidenceRoot, name, args) {
  await withOwnedDirectory(workspace, async handle => {
    const snapshot = await open(join(evidenceRoot, name), 'wx', 0o600);
    try {
      await runWorkspaceHelper(handle, args, snapshot.fd);
      await snapshot.sync();
    } finally { await snapshot.close(); }
  });
  return describeQualificationEvidence(evidenceRoot, name, { singleLink: true });
}

/** Empty recorded entries in place. Keep the directory inode as the retirement anchor. */
export async function retireQualificationWorkspace(workspace, { checkOnly, evidenceRoot, inventory, overlay }) {
  const args = [checkOnly ? '--check-empty' : '--retire', join(evidenceRoot, inventory.path), inventory.sha256, String(inventory.bytes)];
  args.push(workspace.path);
  if (overlay) args.push(overlay.path, overlay.sha256, String(overlay.bytes));
  await withOwnedDirectory(workspace, handle => runWorkspaceHelper(handle, args));
}
