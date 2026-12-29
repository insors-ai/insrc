import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { markFirstHead, REPO_SCHEMA_FILE, RepoSchemaGate, writeRepoSchema } from '../repo-schema.js';
import { RepoSchemaError } from '../types.js';

describe('RepoSchemaGate', () => {
	it('RepoSchemaGate: no marker and no heads reads as current; a head and no marker reads as 1', () => {
		const repo = mkdtempSync(join(tmpdir(), 'schema-'));
		try {
			const put = (text: string) => { mkdirSync(join(repo, '.insrc'), { recursive: true }); writeFileSync(join(repo, REPO_SCHEMA_FILE), text); };

			// no marker and no .insrc at all: nothing to convert, so the current version; the call writes nothing
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2 });
			assert.equal(RepoSchemaGate.marker(repo), undefined, 'the marker itself is still absent');
			assert.deepEqual(readdirSync(repo), []);
			assert.deepEqual(RepoSchemaGate.require(repo, 2), { ok: true });
			// an .insrc/artifacts with no head, only a change log: still current
			mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
			writeFileSync(join(repo, '.insrc', 'artifacts', 'DEF-0123456789abcdef.log.jsonl'), '');
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2 });
			// a directory whose name ends in .json is not a head
			mkdirSync(join(repo, '.insrc', 'artifacts', 'notes.json'));
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2 });

			// a head and no marker: version 1, unconverted
			writeFileSync(join(repo, '.insrc', 'artifacts', 'DEF-0123456789abcdef.json'), '{}');
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 1 });
			assert.equal(RepoSchemaGate.require(repo, 1).ok, true);
			const refused = RepoSchemaGate.require(repo, 2);
			assert.equal(refused.ok, false);
			assert.match(refused.ok ? '' : refused.message, /version 1.*version 2/);
			// the refusal names every place a registered repository can be converted from (Story e1bfe4a4 s4 / t10)
			assert.match(refused.ok ? '' : refused.message, /VS Code run 'insrc: Convert workflow records'/);
			assert.match(refused.ok ? '' : refused.message, /JetBrains use Tools > Convert insrc Workflow Records/);
			assert.match(refused.ok ? '' : refused.message, /insrc TUI add the repository again from the Repos pane/);

			// a valid marker
			put(JSON.stringify({ version: 2, convertedAt: '2026-10-20T00:00:00Z' }));
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2, convertedAt: '2026-10-20T00:00:00Z' });
			assert.deepEqual(RepoSchemaGate.require(repo, 2), { ok: true });
			assert.deepEqual(RepoSchemaGate.require(repo, 1), { ok: true });
			assert.equal(RepoSchemaGate.require(repo, 3).ok, false);
			put(JSON.stringify({ version: 2 }));
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2 });

			// an invalid marker throws from read and from require, and is never treated as unconverted
			for (const bad of ['{nope', '[]', '"x"', '{}', '{"version":"2"}', '{"version":1.5}', '{"version":0}', '{"version":2,"convertedAt":5}']) {
				put(bad);
				assert.throws(() => RepoSchemaGate.read(repo), RepoSchemaError, bad);
				assert.throws(() => RepoSchemaGate.require(repo, 2), RepoSchemaError, bad);
			}
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});
});

describe('writeRepoSchema', () => {
	it('writeRepoSchema writes by temporary file and rename', () => {
		const repo = mkdtempSync(join(tmpdir(), 'schema-write-'));
		try {
			writeRepoSchema(repo, { version: 2, convertedAt: '2026-10-22T00:00:00.000Z' });
			assert.deepEqual(RepoSchemaGate.read(repo), { version: 2, convertedAt: '2026-10-22T00:00:00.000Z' });
			assert.deepEqual(readdirSync(join(repo, '.insrc')), ['schema.json'], 'no temporary file is left');
			assert.throws(() => writeRepoSchema(repo, { version: 0 }), RepoSchemaError);
			assert.deepEqual(RepoSchemaGate.read(repo).version, 2, 'a refused write leaves the marker as it was');
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});
});

describe('markFirstHead', () => {
	it('markFirstHead writes the current marker only into a repository with neither a marker nor a head', () => {
		const repo = mkdtempSync(join(tmpdir(), 'schema-first-'));
		try {
			markFirstHead(repo, new Date('2026-12-28T00:00:00.000Z'));
			assert.deepEqual(RepoSchemaGate.marker(repo), { version: 2, convertedAt: '2026-12-28T00:00:00.000Z' });
			// one that already has heads and no marker gets none (it needs converting)
			const legacy = mkdtempSync(join(tmpdir(), 'schema-first-legacy-'));
			try {
				mkdirSync(join(legacy, '.insrc', 'artifacts'), { recursive: true });
				writeFileSync(join(legacy, '.insrc', 'artifacts', 'LLD-0123456789abcdef-s1.json'), '{}');
				markFirstHead(legacy);
				assert.equal(RepoSchemaGate.marker(legacy), undefined);
			} finally { rmSync(legacy, { recursive: true, force: true }); }
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});
});
