/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What a thread needs before it can run a tool: the built-in tools, the two rules that refresh the
 * tracker status after a git pull or push in a registered repo, and the data-driver kinds.
 *
 * All three live in module state, so every thread that runs tools calls this once for itself,
 * before it serves a request: the main thread, each session worker and the shared-state worker.
 * A mistake throws, and a worker that throws here does not start.
 */

import type { DbClient } from '../../db/client.js';
import { listRepos } from '../../db/repos.js';
import { getLogger } from '../../shared/logger.js';
import { registerTrackerRefreshHooks } from '../../workflow/tracker/refresh-hooks.js';
import { registerBuiltinDataDrivers } from '../db/drivers/index.js';
import { registerBuiltinTools } from './builtins/index.js';
import { listTools } from './registry.js';

const log = getLogger('daemon-tools');

export function registerDaemonTools(db: DbClient): void {
	// git:*, gh:*, file:*, shell:*, web:*, cloud:*, ... and the legacy LLM-name aliases (Read, Bash, Grep, ...).
	registerBuiltinTools();
	registerTrackerRefreshHooks({ registeredRepos: async () => new Set((await listRepos(db)).map(r => r.path)) });
	// Drivers register themselves when their module is imported; this logs what is there.
	registerBuiltinDataDrivers();
	log.info({ count: listTools().length }, 'tools registered');
}
