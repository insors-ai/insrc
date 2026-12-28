/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4 s3 t4 — the MCP schema of insrc_build_step lets a malformed designDeviations entry through to the
 * daemon, which refuses it as invalid-design-deviation (the SDK does not answer InvalidParams first).
 * Run: npx tsx --test-force-exit src/mcp/__tests__/build-step-deviations-schema.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'tool-surface.golden.json'), 'utf8')) as { name: string; inputSchema: { properties: Record<string, { items?: { properties?: Record<string, { minLength?: number }>; additionalProperties?: unknown } }> } }[];

test('designDeviations entries are not length-checked by the MCP schema, so the daemon refuses them', async () => {
	const tool = golden.find(t => t.name === 'insrc_build_step')!;
	const item = tool.inputSchema.properties['designDeviations']?.items;
	assert.ok(item?.properties?.['artifactId'] !== undefined && item.properties['change'] !== undefined);
	assert.equal(item.properties['artifactId']!.minLength, undefined);
	assert.equal(item.properties['change']!.minLength, undefined);
	// nor typed: a non-string id reaches the daemon too
	assert.equal((item.properties['artifactId'] as { type?: unknown }).type, undefined);
	assert.equal((item.properties['change'] as { type?: unknown }).type, undefined);
	// the daemon refusal of such an entry is design-deviations.test.ts
});
