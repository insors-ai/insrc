import { constants } from 'node:fs';
import { lstat, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

async function statIfPresent(path) {
  try { return await lstat(path, { bigint: true }); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

const ownsDirectory = (stat, owner) => stat?.isDirectory() && stat.uid === owner;
const sameDirectory = (a, b) => b?.isDirectory() && a.dev === b.dev && a.ino === b.ino && a.uid === b.uid
  && a.birthtimeNs === b.birthtimeNs;
const changed = path => new Error('Disposable qualification workspace changed: ' + path);

/** Called immediately after exclusive creation, while the phase owns the directory. */
export async function captureQualificationWorkspace(path, role) {
  const stat = await statIfPresent(path);
  if (!ownsDirectory(stat, BigInt(process.getuid())) || await realpath(path) !== path) throw changed(path);
  return { role, path, device: String(stat.dev), inode: String(stat.ino), uid: String(stat.uid), created: String(stat.birthtimeNs) };
}

// Installed runtime directories are sealed read-only. Restore only owner write
// on owned directories inside the retired tree, using no-follow handles.
async function prepareForRemoval(path, root) {
  const stat = await statIfPresent(path);
  if (!stat) return;
  if (!ownsDirectory(stat, root.uid) || stat.dev !== root.dev) throw changed(path);
  if (!(stat.mode & 0o200n)) {
    const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
      .catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!handle) return;
    try {
      if (!sameDirectory(stat, await handle.stat({ bigint: true }))) throw changed(path);
      await handle.chmod(Number((stat.mode & 0o7777n) | 0o200n));
    } finally { await handle.close(); }
  }
  const entries = await readdir(path, { withFileTypes: true })
    .catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  for (const entry of entries) {
    if (entry.isDirectory()) await prepareForRemoval(join(path, entry.name), root);
  }
}

/** Finish an interrupted removal using the original directory identity. */
export async function retireQualificationWorkspace(workspace, runId) {
  const { path } = workspace;
  const parent = dirname(path);
  const retired = join(parent, '.qualification-retiring-' + runId + '-' + workspace.role);
  const owner = BigInt(process.getuid());
  const assertOriginal = stat => {
    if (!ownsDirectory(stat, owner) || String(stat.uid) !== workspace.uid
      || String(stat.dev) !== workspace.device || String(stat.ino) !== workspace.inode
      || String(stat.birthtimeNs) !== workspace.created) throw changed(path);
  };
  if (await realpath(parent) !== parent) throw changed(path);
  if (process.platform === 'linux') {
    // A bind mount can have the same device number as its mount point.
    const mounts = await readFile('/proc/self/mountinfo', 'utf8');
    for (const line of mounts.trim().split('\n')) {
      const mount = line.split(' ')[4].replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8)));
      if ([path, retired].some(tree => mount === tree || mount.startsWith(tree + '/'))) {
        throw new Error('Mounted filesystem in disposable qualification workspace: ' + mount);
      }
    }
  }
  const original = await statIfPresent(path);
  if (original) {
    assertOriginal(original);
    if (await statIfPresent(retired)) {
      if (await statIfPresent(path)) throw changed(path);
    } else {
      try { await rename(path, retired); }
      catch (error) { if (error.code !== 'ENOENT' || await statIfPresent(path)) throw error; }
    }
  }
  const stat = await statIfPresent(retired);
  if (!stat) return;
  assertOriginal(stat);
  if (await realpath(retired) !== retired) throw changed(retired);
  await prepareForRemoval(retired, stat);
  const current = await statIfPresent(retired);
  if (!current) return;
  if (!sameDirectory(stat, current)) throw changed(retired);
  await rm(retired, { recursive: true, force: true });
}
