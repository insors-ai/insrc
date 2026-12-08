/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { join } from 'node:path';
import { canonicalJson } from '../design/corpus/canonical.js';
import { parseWslJson } from './wsl-codec.js';
import { WslEnrollmentFiles, refuseEnrollment } from './wsl-enrollment-files.js';
import type { WslEnrollmentFilesystemScope } from './wsl-enrollment-files.js';
import { WslAdmissionFloorStore } from './wsl-floor-store.js';
import type { WslAuthorityLane } from './wsl-floor-store.js';

/** The independently authenticated launcher creates this registry and its lock
 * exactly once. Registration is durable BEFORE the first floor directory: a
 * missing or partially initialized registered floor can never reset replay state.
 * The returned owner retains every ancestor pin throughout the whole operation. */
export async function openWslBootstrapFloors(cache: string, scope: WslEnrollmentFilesystemScope,
 lane: WslAuthorityLane, authorityId: string, signal?: AbortSignal): Promise<{ store: WslAdmissionFloorStore; recheck(): void; close(): void }> {
 if (!/^[a-f0-9]{64}$/.test(authorityId) || !['source', 'managed'].includes(lane)) return refuseEnrollment('context');
 const files = new WslEnrollmentFiles(scope, { signal }), registry = join(cache, 'authorities');
 try {
  const key = lane + '-' + authorityId, root = join(registry, key), registration = key + '.json';
  files.directory(registry);
  const store = new WslAdmissionFloorStore(root, lane, authorityId);
  await files.lock(registry, async () => {
   const names = files.entries(registry, 259), marker = files.read(registry, registration, true);
   const expected = { version: 1, domain: 'wsl-s1-bootstrap-authority-v1', lane, authorityId, root };
   if (marker === undefined) {
    if (names.includes(key) || names.length >= 257) return refuseEnrollment('recovery');
    files.writeNew(registry, registration, expected);
    files.createDirectory(root);
    store.initializeNew(); files.sync(root);
   } else if (canonicalJson(parseWslJson(marker)) !== canonicalJson(expected)) return refuseEnrollment('recovery');
   // The verifier refuses unknown/partial/missing floor state before trust reads.
   files.directory(root);
   await store.exclusive(async access => { access.read(); });
  });
  return { store, recheck: () => files.recheck(), close: () => files.close() };
 } catch (error) { files.close(); throw error; }
}
