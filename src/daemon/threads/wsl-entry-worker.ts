/* Copyright (c) Procix Software India. Licensed under the MIT License. */
/** Private worker bootstrap. Worker data selects a fixed daemon body only;
 * it never supplies admission, a root, a runtime or a serialized lease. */
import { isMainThread, workerData } from 'node:worker_threads';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInstalledWslApplication } from '../../shared/wsl-entry-admission.js';

const bodies = new Set(['admin-worker', 'indexing-worker', 'summary-worker', 'session-worker',
 'scratchpad-index-worker', 'scratchpad-query-worker', 'managed-temp-sweep-worker']);
const name: unknown = workerData?.__insrcWslWorker;
if (isMainThread || typeof name !== 'string' || !bodies.has(name)) throw new Error('Invalid fixed WSL daemon worker');
const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
await runInstalledWslApplication(root, 'daemon', () => import(new URL(`./${name}.js`, import.meta.url).href));
