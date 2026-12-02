/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRepoSettingsHandlers } from '../../../daemon/repo-settings.js';
import type { SettingsResult } from '../../../daemon/repo-settings.js';
import { PATHS } from '../../../shared/paths.js';
import { repoConfigPath } from '../repo-config.js';
import { moveLegacyRepoConfig } from '../repo-config-store.js';

const SRC = fileURLToPath(new URL('../../../', import.meta.url));
const OWN_FILE = fileURLToPath(import.meta.url);

/** Every .ts and .tsx file under src, as absolute paths. */
function sourceFiles(dir: string = SRC): string[] {
	return readdirSync(dir).flatMap(name => {
		const full = join(dir, name);
		if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(full);
		return /\.tsx?$/.test(name) ? [full] : [];
	});
}

/** The variable and its restore, so a test never leaks the override into another. */
function withEnv(name: string, value: string | undefined, run: () => void): void {
	const before = process.env[name];
	if (value === undefined) delete process.env[name]; else process.env[name] = value;
	try { run(); } finally { if (before === undefined) delete process.env[name]; else process.env[name] = before; }
}

function inTempDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'repo-config-'));
	try { run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('repo-config.test.ts: moveLegacyRepoConfig renames github.json to repo-config.json when only the old file exists, leaving no github.json and the same content byte for byte, and returns nothing-to-move when there is no github.json', () => {
	inTempDir(dir => {
		const bytes = Buffer.from('{ "repos": {"/a": {"owner": "o"}},\r\n\t"x": "é✓" }\n\n', 'utf8');
		writeFileSync(join(dir, 'github.json'), bytes);
		assert.deepEqual(moveLegacyRepoConfig(dir), { status: 'moved' });
		assert.equal(existsSync(join(dir, 'github.json')), false);
		assert.deepEqual(readFileSync(join(dir, 'repo-config.json')), bytes);
	});
	inTempDir(dir => {
		assert.deepEqual(moveLegacyRepoConfig(dir), { status: 'nothing-to-move' });
		assert.equal(existsSync(join(dir, 'repo-config.json')), false, 'nothing is created when there is nothing to move');
	});
	inTempDir(dir => {
		writeFileSync(join(dir, 'repo-config.json'), '{}');
		assert.deepEqual(moveLegacyRepoConfig(dir), { status: 'nothing-to-move' }, 'a current file alone is left as it is');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{}');
	});
});

test('repo-config.test.ts: moveLegacyRepoConfig leaves both files untouched and returns both-exist when both exist, never overwrites an existing repo-config.json, returns failed with a note and leaves github.json in place when the rename throws, and never throws', () => {
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"old":true}');
		writeFileSync(join(dir, 'repo-config.json'), '{"current":true}');
		const both = moveLegacyRepoConfig(dir);
		assert.equal(both.status, 'both-exist');
		assert.match(both.note ?? '', /github\.json.*repo-config\.json.*both exist/);
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"old":true}');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"current":true}', 'the current file is never overwritten');
	});
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"old":true}');
		const failed = moveLegacyRepoConfig(dir, { link: () => { throw new Error('EACCES: permission denied'); } });
		assert.equal(failed.status, 'failed');
		assert.match(failed.note ?? '', /EACCES/);
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"old":true}', 'the old file stays');
		assert.equal(existsSync(join(dir, 'repo-config.json')), false);
		// a non-Error rejection is still a result, not an exception
		assert.equal(moveLegacyRepoConfig(dir, { link: () => { throw 'nope'; } }).status, 'failed');
	});
	// the rename that claims the old name throws (Windows refuses to rename a file another program has open): the new name was
	// published, the old one stays, both hold the same content, the result says so, and nothing throws
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const failed = moveLegacyRepoConfig(dir, { rename: () => { throw Object.assign(new Error('EBUSY: resource busy or locked, rename'), { code: 'EBUSY' }); } });
		assert.equal(failed.status, 'failed');
		assert.match(failed.note ?? '', /could not be set aside.*EBUSY/);
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"legacy":true}', 'the old file stays');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"legacy":true}', 'the new name holds the same content');
		assert.equal(readdirSync(dir).filter(n => n.endsWith('.removing')).length, 0);
		// a non-Error rejection is still a result
		inTempDir(other => {
			writeFileSync(join(other, 'github.json'), '{}');
			assert.equal(moveLegacyRepoConfig(other, { rename: () => { throw 'nope'; } }).status, 'failed');
		});
		// a directory that cannot be read is a failed result, not an exception
		assert.equal(moveLegacyRepoConfig(join(dir, 'github.json', 'not-a-directory')).status, 'failed');
	});
});

test('repo-config.test.ts: a repo-config.json created between the presence check and the move is not replaced, and neither file changes', () => {
	// another process creates the new file after moveLegacyRepoConfig has seen it absent and before the move
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { beforeCreate: () => writeFileSync(join(dir, 'repo-config.json'), '{"newer":true}') });
		assert.equal(result.status, 'both-exist');
		assert.match(result.note ?? '', /both exist.*neither was changed/);
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"newer":true}', 'the newer settings are not replaced');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"legacy":true}', 'the legacy file is not removed');
	});
	// the same interleaving for a symbolic-link github.json
	inTempDir(dir => {
		const target = join(dir, 'real-settings.json');
		writeFileSync(target, '{"linked":true}');
		symlinkSync(target, join(dir, 'github.json'));
		const result = moveLegacyRepoConfig(dir, { beforeCreate: () => writeFileSync(join(dir, 'repo-config.json'), '{"newer":true}') });
		assert.equal(result.status, 'both-exist');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"newer":true}');
		assert.equal(lstatSync(join(dir, 'github.json')).isSymbolicLink(), true);
	});
	// and when the new file appears at the link itself, the file system's exclusive link refuses it
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { link: (from, to) => { writeFileSync(to, '{"newer":true}'); linkSync(from, to); } });
		assert.equal(result.status, 'both-exist');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"newer":true}');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"legacy":true}');
	});
});

/** What an editor that saves atomically does to a file: writes a temporary file and renames it over the path. */
function replaceAtomically(path: string, content: string): void {
	writeFileSync(`${path}.editor-tmp`, content);
	renameSync(`${path}.editor-tmp`, path);
}

test('repo-config.test.ts: the old name is removed only if it is still the file that was moved, so a newer github.json that replaced it is kept', () => {
	const removing = (dir: string): string[] => readdirSync(dir).filter(n => n.endsWith('.removing'));
	// an editor saves a newer github.json (atomically, by renaming a temporary file over it) before the old name is claimed
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"older":true}');
		const result = moveLegacyRepoConfig(dir, { beforeClaim: () => replaceAtomically(join(dir, 'github.json'), '{"newer":true,"longer":"content"}') });
		assert.equal(result.status, 'both-exist');
		assert.match(result.note ?? '', /changed while it was being moved and was left in place/);
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"newer":true,"longer":"content"}', 'the newer legacy settings are kept under their name');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"older":true}', 'repo-config.json holds what was moved');
		assert.deepEqual(removing(dir), [], 'the claimed name is given back');
	});
	// an in-place edit (same inode, later time) changes the identity too
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"a":1}');
		const result = moveLegacyRepoConfig(dir, { beforeClaim: () => { const at = new Date(Date.now() + 5000); writeFileSync(join(dir, 'github.json'), '{"a":2}'); utimesSync(join(dir, 'github.json'), at, at); } });
		assert.equal(result.status, 'both-exist');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"a":2}');
		assert.deepEqual(removing(dir), []);
	});
	// the interval a check-then-delete cannot close: the editor replaces github.json after the identity would have been checked,
	// at the moment of the delete. Only the claimed name is deleted, so the newer file survives.
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"older":true}');
		const result = moveLegacyRepoConfig(dir, { unlink: path => { replaceAtomically(join(dir, 'github.json'), '{"newer":true}'); unlinkSync(path); } });
		assert.equal(result.status, 'moved');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"newer":true}', 'the newer settings survive the delete');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"older":true}');
		assert.deepEqual(removing(dir), []);
	});
	// and when the editor saves right after the claim, before the claimed file is judged
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"older":true}');
		const result = moveLegacyRepoConfig(dir, { afterClaim: () => writeFileSync(join(dir, 'github.json'), '{"newer":true}') });
		assert.equal(result.status, 'moved');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"newer":true}');
		assert.deepEqual(removing(dir), []);
	});
	// the newer file was claimed and its name cannot be given back because yet another github.json appeared: nothing is lost
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"older":true}');
		const result = moveLegacyRepoConfig(dir, {
			beforeClaim: () => replaceAtomically(join(dir, 'github.json'), '{"newer":true,"longer":"content"}'),
			afterClaim: () => writeFileSync(join(dir, 'github.json'), '{"newest":true}'),
		});
		assert.equal(result.status, 'both-exist');
		const kept = removing(dir);
		assert.equal(kept.length, 1, 'the newer file stays under the claimed name');
		assert.match(result.note ?? '', new RegExp(kept[0]!.replace(/\./g, '\\.')));
		assert.equal(readFileSync(join(dir, kept[0]!), 'utf8'), '{"newer":true,"longer":"content"}');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"newest":true}', 'the newest file is untouched');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"older":true}');
	});
	// the old name already gone is not a failure
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { beforeClaim: () => rmSync(join(dir, 'github.json')) });
		assert.equal(result.status, 'moved');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"legacy":true}');
	});
	// the claimed copy cannot be deleted (a locked file on Windows): the move is done, the leftover is named and harmless
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { unlink: () => { throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); } });
		assert.equal(result.status, 'moved');
		assert.match(result.note ?? '', /could not be deleted.*by hand/);
		assert.equal(existsSync(join(dir, 'github.json')), false);
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"legacy":true}');
		assert.equal(removing(dir).length, 1);
	});
});

test('repo-config.test.ts: where hard links are not supported the move fails with a note to rename the file by hand, and changes nothing', () => {
	const noHardLinks = (): never => { throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); };
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { link: noHardLinks });
		assert.equal(result.status, 'failed');
		assert.match(result.note ?? '', /does not support hard links.*rename .*github\.json to .*repo-config\.json by hand/);
		assert.equal(existsSync(join(dir, 'repo-config.json')), false, 'repo-config.json is never created by copying');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"legacy":true}', 'the old file stays');
		assert.deepEqual(readdirSync(dir), ['github.json'], 'nothing else is left in the directory');
	});
	// a repo-config.json that appears is never replaced or removed, here at the moment the unsupported link is attempted
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{"legacy":true}');
		const result = moveLegacyRepoConfig(dir, { link: () => { writeFileSync(join(dir, 'repo-config.json'), '{"newer":true}'); return noHardLinks(); } });
		assert.equal(result.status, 'failed');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{"newer":true}');
		assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"legacy":true}');
	});
	// both names, whatever they hold, are left alone by the next boot
	for (const current of ['{"same":true}', '{"same":true,"edited":1}']) {
		inTempDir(dir => {
			writeFileSync(join(dir, 'github.json'), '{"same":true}');
			writeFileSync(join(dir, 'repo-config.json'), current);
			assert.equal(moveLegacyRepoConfig(dir).status, 'both-exist');
			assert.equal(readFileSync(join(dir, 'github.json'), 'utf8'), '{"same":true}');
			assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), current);
		});
	}
});

test('repo-config.test.ts: a second move after a successful one returns nothing-to-move, and a symbolic-link github.json is moved as a link', () => {
	inTempDir(dir => {
		writeFileSync(join(dir, 'github.json'), '{}');
		assert.equal(moveLegacyRepoConfig(dir).status, 'moved');
		assert.equal(moveLegacyRepoConfig(dir).status, 'nothing-to-move');
		assert.equal(readFileSync(join(dir, 'repo-config.json'), 'utf8'), '{}');
	});
	inTempDir(dir => {
		const target = join(dir, 'real-settings.json');
		writeFileSync(target, '{"linked":true}');
		symlinkSync(target, join(dir, 'github.json'));
		assert.equal(moveLegacyRepoConfig(dir).status, 'moved');
		assert.equal(lstatSync(join(dir, 'repo-config.json')).isSymbolicLink(), true, 'the link itself is moved, not its content');
		assert.equal(readlinkSync(join(dir, 'repo-config.json')), target);
		assert.equal(readFileSync(target, 'utf8'), '{"linked":true}');
		assert.equal(existsSync(join(dir, 'github.json')), false);
	});
	inTempDir(dir => {
		symlinkSync(join(dir, 'missing-target.json'), join(dir, 'github.json'));
		assert.equal(moveLegacyRepoConfig(dir).status, 'moved', 'a dangling link is still the old file');
		assert.equal(lstatSync(join(dir, 'repo-config.json')).isSymbolicLink(), true);
	});
});

test('repo-config.test.ts: a source check that src/daemon/application.ts calls moveLegacyRepoConfig after the directories are ensured and before the database is opened, inside a try/catch and only when INSRC_REPO_CONFIG is unset', () => {
	const src = readFileSync(fileURLToPath(new URL('../../../daemon/application.ts', import.meta.url)), 'utf8');
	const ensured = src.indexOf("mkdirSync(PATHS.insrc, { recursive: true });");
	const call = src.indexOf('moveLegacyRepoConfig();');
	// the statements that open the database, not the comment that labels the step
	const getDb = src.indexOf('await getDb()');
	const initDb = src.indexOf('await initDb(');
	assert.ok(ensured > 0 && call > 0 && getDb > 0 && initDb > 0, 'the anchors exist in main');
	assert.ok(ensured < call, 'the move is after the directories are ensured');
	assert.ok(call < getDb && call < initDb, 'the move is before the database is opened');
	assert.equal(src.split('moveLegacyRepoConfig();').length - 1, 1, 'it is called once');
	// An empty INSRC_REPO_CONFIG counts as unset, as in repoConfigPath, so the move and the path agree on the location.
	const guard = "if ((process.env['INSRC_REPO_CONFIG'] ?? '').length === 0) {";
	const guardAt = src.indexOf(guard, ensured);
	assert.ok(guardAt > 0 && guardAt < call, 'the move runs only when the override is unset');
	assert.match(src.slice(guardAt, call), /^if \(\(process\.env\['INSRC_REPO_CONFIG'\] \?\? ''\)\.length === 0\) \{\s*try \{\s*$/, 'the call is directly inside the guard and a try');
	assert.match(src.slice(call, call + 400), /^moveLegacyRepoConfig\(\);\s*\} catch \(err\) \{\s*log\.warn\(/, 'a failure is caught and logged');
});

test('repo-config.test.ts: repoConfigPath returns the INSRC_REPO_CONFIG value when it is set and non-empty, PATHS.insrc/repo-config.json otherwise, and ignores INSRC_GITHUB_CONFIG', () => {
	withEnv('INSRC_REPO_CONFIG', '/tmp/elsewhere/settings.json', () => {
		assert.equal(repoConfigPath(), '/tmp/elsewhere/settings.json');
	});
	for (const unset of [undefined, '']) {
		withEnv('INSRC_REPO_CONFIG', unset, () => {
			assert.equal(repoConfigPath(), join(PATHS.insrc, 'repo-config.json'), unset === undefined ? 'unset' : 'empty counts as unset');
		});
	}
	// The old variable is no longer read, alone or beside the new one.
	withEnv('INSRC_REPO_CONFIG', undefined, () => withEnv('INSRC_GITHUB_CONFIG', '/tmp/old/github.json', () => {
		assert.equal(repoConfigPath(), join(PATHS.insrc, 'repo-config.json'));
	}));
	withEnv('INSRC_REPO_CONFIG', '/tmp/new.json', () => withEnv('INSRC_GITHUB_CONFIG', '/tmp/old/github.json', () => {
		assert.equal(repoConfigPath(), '/tmp/new.json');
	}));
});

test("repo-config.test.ts: after a boot move, repo.settings.get and repo.settings.set through the real handlers read and write repo-config.json and keep the repo's entry", async () => {
	const dir = mkdtempSync(join(tmpdir(), 'repo-config-handlers-'));
	try {
		const repo = '/work/repo';
		const legacy = { default: { type: 'github', ghHost: 'default.example' }, repos: { [repo]: { type: 'github', owner: 'acme', repo: 'widgets', ghHost: 'old.example' } } };
		writeFileSync(join(dir, 'github.json'), JSON.stringify(legacy));
		assert.equal(moveLegacyRepoConfig(dir).status, 'moved');

		const handlers = createRepoSettingsHandlers({
			registeredRepos: async () => [repo],
			configPath: () => join(dir, 'repo-config.json'),
			readPolicy: async () => ({ ok: true, value: 'none' }),
			makeTracker: () => ({ whoAmI: () => ({ ok: true, value: 'octocat' }) }),
		});
		const read = await handlers['repo.settings.get']!({ repo }) as SettingsResult;
		assert.ok(read.ok, JSON.stringify(read));
		assert.deepEqual(read.payload.values, { type: 'github', owner: 'acme', repo: 'widgets', ghHost: 'old.example' }, 'the moved file is the one read');

		const written = await handlers['repo.settings.set']!({ repo, key: 'ghHost', value: 'new.example' }) as SettingsResult;
		assert.ok(written.ok, JSON.stringify(written));
		const onDisk = JSON.parse(readFileSync(join(dir, 'repo-config.json'), 'utf8')) as typeof legacy;
		assert.equal(onDisk.repos[repo]!.ghHost, 'new.example');
		assert.equal(onDisk.repos[repo]!.owner, 'acme', "the repo's other keys are kept");
		assert.deepEqual(onDisk.default, legacy.default, 'the default entry is kept');
		assert.equal(existsSync(join(dir, 'github.json')), false, 'nothing is written under the old name');
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('repo-config.test.ts: a source scan finds no file under src that names INSRC_GITHUB_CONFIG, githubConfigPath, github-store, GithubConfigFile, GithubEntry, loadGithubConfigFile or GithubConfigError', () => {
	// GithubConfigError is not scanned for under src as a whole. It is the error the GitHub-tracker resolution throws
	// when GitHub is requested and no owner/repo resolves, so it is a tracker name and stays (a deviation from the LLD,
	// which took it for a file-layer error): the file layer, repo-config.ts and repo-config-store.ts, must not name it.
	const oldNames = ['INSRC_GITHUB_CONFIG', 'githubConfigPath', 'github-store', 'GithubConfigFile', 'GithubEntry', 'loadGithubConfigFile'];
	const found: string[] = [];
	for (const file of sourceFiles()) {
		if (file === OWN_FILE) continue;
		const text = readFileSync(file, 'utf8');
		const rel = relative(SRC, file);
		for (const name of oldNames) if (text.includes(name)) found.push(`${rel}: ${name}`);
		if (/\/config\/repo-config(-store)?\.ts$/.test(file) && text.includes('GithubConfigError')) found.push(`${rel}: GithubConfigError`);
	}
	assert.deepEqual(found, []);
});

test('repo-config.test.ts: a source scan finds the GitHub-tracker names (resolveGithubConfig, resolveGithubConfigFromFile, resolveBranchPattern, resolveStrictTrackerTarget, parseGithubRemoteUrl) still exported from github.ts and the file layer exported from repo-config.ts', () => {
	const github = readFileSync(join(SRC, 'workflow/config/github.ts'), 'utf8');
	for (const name of ['resolveGithubConfig', 'resolveGithubConfigFromFile', 'resolveBranchPattern', 'resolveStrictTrackerTarget', 'parseGithubRemoteUrl', 'GithubConfigError', 'TrackerAdapter']) {
		assert.match(github, new RegExp(`export (async function|function|class|type|const|\\{)[^\\n]*\\b${name}\\b`), `github.ts still exports ${name}`);
	}
	const repoConfig = readFileSync(join(SRC, 'workflow/config/repo-config.ts'), 'utf8');
	for (const name of ['repoConfigPath', 'loadRepoConfigFile', 'RepoConfigFile', 'RepoConfigEntry', 'TrackerAdapter']) {
		assert.match(repoConfig, new RegExp(`export (function|interface|type) ${name}\\b`), `repo-config.ts exports ${name}`);
	}
	// and github.ts does not define the file layer a second time
	for (const name of ['repoConfigPath', 'loadRepoConfigFile', 'RepoConfigFile', 'RepoConfigEntry']) {
		assert.doesNotMatch(github, new RegExp(`export (function|interface|type) ${name}\\b`), `github.ts does not define ${name}`);
	}
});
