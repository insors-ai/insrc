/* Copyright (c) Procix Software India. Licensed under the MIT License. */
/** Public daemon entry: application dependencies load only after S1 admission. */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInstalledWslApplication } from '../shared/wsl-entry-admission.js';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
await runInstalledWslApplication(root, 'daemon', () => import('./main.js'));
