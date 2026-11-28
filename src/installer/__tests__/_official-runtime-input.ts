/** Read-only verified fixture cache. Never repairs, overwrites or deletes a
 * pre-existing cache member; downloaded resources close before publication. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open } from 'node:fs/promises';
import { get } from 'node:https';
import type { IncomingMessage, ClientRequest } from 'node:http';
import { InstallerError } from '../contracts.js';
import { operationTimeBudgets } from '../operation-time-budgets.mjs';
import { closeOwnedFile } from '../owned-file.js';

export interface OfficialFixtureAsset { url: string; sha256: string; bytes: number }
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const retained = (path: string, cause?: unknown) => new InstallerError('fixture-cache-invalid', `Fixture cache is not the expected owned official asset; retained without repair: ${path}`, { cause });
export async function fixtureCacheDirectory(path: string): Promise<void> {
  try { await mkdir(path, { mode: 0o700 }); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause; }
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (process.platform !== 'win32' && (stat.uid !== process.getuid?.() || (stat.mode & 0o7077)))) throw retained(path);
}
async function cached(path: string, asset: OfficialFixtureAsset): Promise<boolean> {
  let before;
  try { before = await lstat(path); } catch (cause) { if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return false; throw cause; }
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size !== asset.bytes
    || (process.platform !== 'win32' && (before.uid !== process.getuid?.() || (before.mode & 0o7022)))) throw retained(path);
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat();
    if (stat.dev !== before.dev || stat.ino !== before.ino || !stat.isFile() || stat.nlink !== 1 || stat.size !== asset.bytes) throw retained(path);
    const bytes = Buffer.alloc(asset.bytes + 1); let count = 0;
    while (count < bytes.length) { const value = await file.read(bytes, count, bytes.length - count, null); if (!value.bytesRead) break; count += value.bytesRead; }
    const after = await lstat(path), final = await file.stat();
    if (count !== asset.bytes || digest(bytes.subarray(0, count)) !== asset.sha256 || after.isSymbolicLink()
      || after.dev !== before.dev || after.ino !== before.ino || final.size !== before.size || final.mtimeMs !== before.mtimeMs || final.ctimeMs !== before.ctimeMs) throw retained(path);
    return true;
  } finally { await closeOwnedFile(file); }
}
async function download(asset: OfficialFixtureAsset): Promise<Buffer> {
  let request: ClientRequest | undefined, response: IncomingMessage | undefined;
  let requestClosed: Promise<void> | undefined, responseClosed: Promise<void> | undefined;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      request = get(asset.url, { agent: false, signal: AbortSignal.timeout(operationTimeBudgets().runtime.acquisitionMs) }, value => {
        response = value; responseClosed = new Promise<void>(done => value.once('close', done));
        value.on('error', reject); value.on('aborted', () => reject(Error('Official fixture response aborted')));
        if (value.statusCode !== 200) { value.destroy(); reject(Error('Official runtime fixture HTTP failure')); return; }
        const chunks: Buffer[] = []; let count = 0;
        value.on('data', (chunk: Buffer) => { count += chunk.length; if (count > asset.bytes) value.destroy(Error('Official fixture grew')); else chunks.push(chunk); });
        value.on('end', () => resolve(Buffer.concat(chunks)));
      });
      requestClosed = new Promise<void>(done => request!.once('close', done)); request.on('error', reject);
    });
  } finally {
    response?.destroy(); request?.destroy();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([Promise.all([requestClosed, responseClosed]), new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new InstallerError('resource-close-uncertain', 'Official fixture HTTP closure remains unconfirmed')), operationTimeBudgets().runtime.resourceDrainMs);
      })]);
    } finally { if (timer) clearTimeout(timer); }
  }
}
export async function officialFixtureAsset(path: string, asset: OfficialFixtureAsset): Promise<string> {
  assert.ok(Number.isSafeInteger(asset.bytes) && asset.bytes > 0 && asset.bytes <= 100 * 1024 * 1024);
  assert.match(asset.sha256, /^[a-f0-9]{64}$/); assert.equal(new URL(asset.url).origin, 'https://nodejs.org');
  if (await cached(path, asset)) return path;
  const bytes = await download(asset); assert.equal(bytes.length, asset.bytes); assert.equal(digest(bytes), asset.sha256);
  let file;
  try { file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause; assert.equal(await cached(path, asset), true); return path; }
  try { await file.writeFile(bytes); await file.sync(); }
  finally { await closeOwnedFile(file); }
  // Includes the pathname identity check; never trust a concurrent replacement.
  assert.equal(await cached(path, asset), true); return path;
}
