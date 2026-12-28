/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4 s3 t4 — a validate turn's `designDeviations` is checked before anything runs and recorded on the BUILD
 * record (the last turn that names any wins).
 * Run: npx tsx --test-force-exit src/daemon/steps/build-step/__tests__/design-deviations.test.ts
 */

import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { handleBuildStep } from '../handler.js';
import { _setBuildValidateCheckRunnerForTests, _setBuildValidateClockForTests, _setBuildValidateProviderForTests } from '../phases/validate.js';
import type { ValidationCheckResults } from '../validation-checks.js';
import '../../../../workflow/__tests__/helpers/converted-repos.js';
import { seedIssue } from '../../../../workflow/__tests__/helpers/approved-issue.js';

const HASH = 'b1c2d3e4f5a6b7c8';
const OTHER = 'c2d3e4f5a6b7c8d9';
const TRIVIAL = { standalone: true, epicHash: HASH, storyId: 's1', sizeClass: 'trivial', focus: 'a guard' };
const PASSING: ValidationCheckResults = {
	typecheck: { ok: true, command: 'npx tsc --noEmit', exitCode: 0, timedOut: false, durationMs: 1, outputTail: '' },
	tests:     { ok: true, command: 'npx tsx --test x.test.ts', exitCode: 0, timedOut: false, durationMs: 1, outputTail: '' },
};
_setBuildValidateCheckRunnerForTests(async () => PASSING);
_setBuildValidateClockForTests(() => '2026-12-28T00:00:00.000Z');
let judged = 0;
_setBuildValidateProviderForTests({ async runReadOnlySession<T>() { judged++; return { taskId: 's1', passed: true, checks: [], scopeRespected: true, reason: 'ok' } as T; } });
after(() => { _setBuildValidateProviderForTests(undefined); _setBuildValidateClockForTests(undefined); _setBuildValidateCheckRunnerForTests(undefined); });

const repo = mkdtempSync(join(tmpdir(), 'insrc-deviations-'));
after(() => rmSync(repo, { recursive: true, force: true }));
seedIssue(repo, HASH, { createdAt: '2026-03-01T00:00:00.000Z' });
const artifacts = join(repo, '.insrc', 'artifacts');
mkdirSync(artifacts, { recursive: true });
for (const id of [`LLD-${HASH}-s1`, `HLD-${HASH}`, `LLD-${OTHER}-s1`]) writeFileSync(join(artifacts, `${id}.json`), JSON.stringify({ meta: {}, body: {}, citations: [] }));
// a directory and an unreadable head where a record should be
mkdirSync(join(artifacts, `LLD-${HASH}-s2.json`));
writeFileSync(join(artifacts, `LLD-${HASH}-s3.json`), '{ not json');
writeFileSync(join(artifacts, `LLD-${HASH}-s4.json`), JSON.stringify({ meta: {} }));   // no body: the store's decoder rejects it
const buildPath = join(artifacts, `BUILD-${HASH}-s1.json`);

const dev = (artifactId: string, change = 'changed'): { artifactId: string; change: string } => ({ artifactId, change });

async function validate(designDeviations?: readonly unknown[]): Promise<Record<string, unknown>> {
	const env = await handleBuildStep({ phase: 'validate', target: 's1', repo, standalone: TRIVIAL as never, ...(designDeviations !== undefined ? { designDeviations } : {}) } as never);
	return JSON.parse(env.content[0]!.text) as Record<string, unknown>;
}

describe('validate designDeviations', () => {
	it('invalid-design-deviation refused; valid list recorded', async () => {
		// a bad kind, a foreign Epic's record, a missing record and a malformed id: refused, nothing run or written
		const refused = await validate([dev(`BUILD-${HASH}-s1`), dev(`LLD-${OTHER}-s1`), dev(`LLD-${HASH}-s9`), dev('not-an-id'), dev(`LLD-${HASH}-s2`), dev(`LLD-${HASH}-s3`), dev(`HLD-${HASH}`, ' '), dev(`LLD-${HASH}-s4`), dev(''), { artifactId: 123, change: 7 }]);
		assert.equal(refused['next'], 'error');
		const error = refused['error'] as { code: string; message: string };
		assert.equal(error.code, 'invalid-design-deviation');
		for (const part of [`BUILD-${HASH}-s1 is not an HLD, LLD or DEF id`, `LLD-${OTHER}-s1 belongs to another Epic`, `LLD-${HASH}-s9 has no readable record`, 'not-an-id is not',
			`LLD-${HASH}-s2 has no readable record`, `LLD-${HASH}-s3 has no readable record`, 'entry 7 says no `change`', `LLD-${HASH}-s4 has no readable record`, 'entry 9 is not an HLD, LLD or DEF id', 'entry 10 says no `change`', 'entry 10 is not an HLD, LLD or DEF id']) assert.ok(error.message.includes(part), error.message);
		assert.equal(judged, 0, 'nothing was judged');
		assert.equal(existsSync(buildPath), false, 'no BUILD record was written');

		// a value that is not a list, and an entry that is not an object, are refused the same way
		for (const bad of [{ artifactId: `HLD-${HASH}` }, 'HLD', [null]] as unknown[]) {
			const r = await validate(bad as readonly unknown[]);
			assert.equal((r['error'] as { code: string } | undefined)?.code, 'invalid-design-deviation', JSON.stringify(r));
		}
		assert.equal(judged, 0);

		// a valid list is recorded on the BUILD record
		const ok = await validate([dev(`LLD-${HASH}-s1`, 'renamed the field'), dev(`HLD-${HASH}`, 'split the contract')]);
		assert.equal(ok['next'], 'done', JSON.stringify(ok));
		const body = (): Record<string, unknown> => (JSON.parse(readFileSync(buildPath, 'utf8')) as { body: Record<string, unknown> }).body;
		assert.deepEqual(body()['designDeviations'], [dev(`LLD-${HASH}-s1`, 'renamed the field'), dev(`HLD-${HASH}`, 'split the contract')]);

		// a later turn that names none keeps it; one that names a list replaces it
		await validate();
		assert.deepEqual(body()['designDeviations'], [dev(`LLD-${HASH}-s1`, 'renamed the field'), dev(`HLD-${HASH}`, 'split the contract')]);
		await validate([dev(`HLD-${HASH}`, 'kept one contract')]);
		assert.deepEqual(body()['designDeviations'], [dev(`HLD-${HASH}`, 'kept one contract')]);
	});
});
