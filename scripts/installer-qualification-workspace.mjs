import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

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

async function emptyOwnedDirectory(handle, checkOnly) {
  const args = checkOnly ? [emptyWorkspace, '--check-empty'] : [emptyWorkspace];
  const child = spawn('/usr/bin/python3', args, { stdio: ['pipe', 'ignore', 'pipe', handle.fd] });
  let error = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', value => { if (error.length < 4096) error += value.slice(0, 4096 - error.length); });
  try {
    const [code] = await once(child, 'close');
    if (code !== 0) throw new Error('Qualification workspace disposal failed: ' + error.trim());
  } finally { child.stdin.destroy(); }
}

/** Empty the captured directory in place. Keep its empty inode as the retirement anchor. */
export async function retireQualificationWorkspace(workspace, { checkOnly = false } = {}) {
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
    await emptyOwnedDirectory(handle, checkOnly);
    if (!sameDirectory(stat, await statIfPresent(path))) throw changed(path);
  } finally { await handle.close(); }
}
