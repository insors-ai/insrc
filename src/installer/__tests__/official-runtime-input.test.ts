import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { officialFixtureAsset, fixtureCacheDirectory } from './_official-runtime-input.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
const bytes = Buffer.from('official fixture bytes'), asset = { url: 'https://nodejs.org/download/release/v22.22.1/test-only-cached-input', bytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex') };

test('official fixture cache preserves corrupt or linked existing entries without network repair', async t => {
  const capture = await ownedRuntimeHome('insrc-cache-');
  try {
    let requests = 0; t.mock.method(https, 'get', () => { requests++; throw Error('Existing invalid cache must never download'); }); syncBuiltinESMExports();
    const file = join(capture.root, 'input'); fs.writeFileSync(file, 'unknown cache bytes', { mode: 0o600 }); const before = fs.lstatSync(file);
    await assert.rejects(officialFixtureAsset(file, asset), { code: 'fixture-cache-invalid' });
    assert.equal(fs.readFileSync(file, 'utf8'), 'unknown cache bytes'); assert.equal(fs.lstatSync(file).ino, before.ino);
    const link = join(capture.root, 'link'); fs.symlinkSync(file, link); capture.allowFixtureSymlink(link);
    await assert.rejects(officialFixtureAsset(link, asset), { code: 'fixture-cache-invalid' }); assert.equal(requests, 0);
    assert.equal(fs.lstatSync(file).mode, before.mode);
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); await capture.cleanup(); }
});

test('official fixture cache reuses exact bytes and refuses an unsafe existing cache directory', async () => {
  const capture = await ownedRuntimeHome('insrc-cache-');
  try {
    const directory = join(capture.root, 'cache'); await fixtureCacheDirectory(directory);
    const file = join(directory, 'input'); fs.writeFileSync(file, bytes, { mode: 0o600 }); const before = fs.lstatSync(file);
    assert.equal(await officialFixtureAsset(file, asset), file); assert.equal(fs.lstatSync(file).ino, before.ino);
    assert.equal(fs.lstatSync(file).ctimeMs, before.ctimeMs);
    const link = join(capture.root, 'directory-link'); fs.symlinkSync(directory, link, 'dir'); capture.allowFixtureSymlink(link);
    await assert.rejects(fixtureCacheDirectory(link), { code: 'fixture-cache-invalid' });
  } finally { await capture.cleanup(); }
});

test('official fixture publication waits for original HTTP closure and never overwrites a raced cache member', async t => {
  const capture = await ownedRuntimeHome('insrc-cache-');
  const requests: EventEmitter[] = [];
  try {
    for (const race of [false, true]) {
      const file = join(capture.root, race ? 'race' : 'download');
      let destroyed!: () => void; const destruction = new Promise<void>(resolve => { destroyed = resolve; });
      const request = new EventEmitter() as EventEmitter & { destroy(): void }; request.destroy = () => { destroyed(); }; requests.push(request);
      capture.trackResource(new Promise<void>(resolve => request.once('close', resolve)));
      t.mock.method(https, 'get', (_url: unknown, _options: unknown, callback: (response: unknown) => void) => {
        const response = Object.assign(Readable.from([bytes]), { statusCode: 200 }); queueMicrotask(() => callback(response)); return request;
      }); syncBuiltinESMExports();
      const pending = officialFixtureAsset(file, asset); void pending.catch(() => {});
      await destruction; assert.equal(fs.existsSync(file), false, 'Complete response bytes alone are not closure authority');
      if (race) fs.writeFileSync(file, 'another writer', { mode: 0o600 });
      request.emit('close');
      if (race) { await assert.rejects(pending, { code: 'fixture-cache-invalid' }); assert.equal(fs.readFileSync(file, 'utf8'), 'another writer'); }
      else { assert.equal(await pending, file); assert.deepEqual(fs.readFileSync(file), bytes); }
      t.mock.restoreAll(); syncBuiltinESMExports();
    }
  } finally { for (const request of requests) request.emit('close'); t.mock.restoreAll(); syncBuiltinESMExports(); await capture.cleanup(); }
});
