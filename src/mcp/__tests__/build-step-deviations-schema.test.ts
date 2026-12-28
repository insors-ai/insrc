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

test('designDeviations entries are not length-checked by the MCP schema, so the daemon refuses them', () => {
	const tool = golden.find(t => t.name === 'insrc_build_step')!;
	const prop = tool.inputSchema.properties['designDeviations'] as Record<string, unknown> | undefined;
	assert.ok(prop !== undefined, 'the argument is declared');
	// untyped: no type, items or length rule, so any value reaches the daemon, which refuses a bad one itself
	for (const rule of ['type', 'items', 'minItems', 'minLength']) assert.equal(prop[rule], undefined, rule);
	assert.match(String(prop['description']), /artifactId, change/);
});
