/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The default tooling-session provider (sc1). It refuses every request, so no project code can
 * run until a permission gate replaces it. It imports types only.
 */

import type { ToolingRefusal, ToolingSessionProvider } from './unit.js';

const REFUSAL: ToolingRefusal = Object.freeze({ reason: 'permission-off', detail: 'Running project tooling is not permitted.' });

export const refusingToolingSessionProvider: ToolingSessionProvider = Object.freeze({
	sessionFor: () => Promise.resolve(REFUSAL),
});
