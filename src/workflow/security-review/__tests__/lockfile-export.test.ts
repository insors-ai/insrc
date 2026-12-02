/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t5: lockfile export.
 * Run: npx tsx --test src/workflow/security-review/__tests__/lockfile-export.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { findVersionUncertainPipRequirements, generateLockfileExport, generatePipRequirementsExport } from '../lockfile-export.js';

function tmpDir(): string {
	return mkdtempSync(join(tmpdir(), 'insrc-lockfile-export-'));
}

const POETRY_LOCK = `
[[package]]
name = "requests"
version = "2.25.1"
description = "HTTP library"
optional = false
python-versions = "*"

[[package]]
name = "mylib"
version = "0.1.0"
description = "private git dependency"
optional = false
python-versions = "*"

[package.source]
type = "git"
url = "https://github.com/example/mylib.git"
reference = "main"
resolved_reference = "abc123"
`;

test('generateLockfileExport(poetry): a poetry.lock entry with a git/path/url source -> excluded, added to unresolvedDependencies', () => {
	const dir = tmpDir();
	try {
		writeFileSync(join(dir, 'poetry.lock'), POETRY_LOCK);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('poetry', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('mylib'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('mylib')), JSON.stringify(unresolvedDependencies));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('generateLockfileExport(poetry): a poetry.lock entry with an exact PyPI pin is included in the generated requirementsPath', () => {
	const dir = tmpDir();
	try {
		writeFileSync(join(dir, 'poetry.lock'), POETRY_LOCK);
		const { requirementsPath } = generateLockfileExport('poetry', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(generated.includes('requests==2.25.1'), generated);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('findVersionUncertainPipRequirements: a plain pip requirements.txt entry with a version range -> recorded in unresolvedDependencies as version-uncertain', () => {
	const dir = tmpDir();
	try {
		const requirementsPath = join(dir, 'requirements.txt');
		const original = 'flask>=2.0.0\nrequests==2.25.1\n';
		writeFileSync(requirementsPath, original);
		const uncertain = findVersionUncertainPipRequirements(requirementsPath);
		assert.ok(uncertain.some(d => d.includes('flask')), JSON.stringify(uncertain));
		assert.ok(!uncertain.some(d => d.includes('requests')), JSON.stringify(uncertain));
		assert.equal(readFileSync(requirementsPath, 'utf8'), original, 'requirements.txt must never be rewritten');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("generateLockfileExport(poetry): a poetry.lock '[package.source]' using single-quoted TOML strings (type = 'git') is still excluded, not just double-quoted", () => {
	const dir = tmpDir();
	try {
		const lock = `
[[package]]
name = 'requests'
version = '2.25.1'

[[package]]
name = 'mylib'
version = '0.1.0'

[package.source]
type = 'git'
url = 'https://github.com/example/mylib.git'
`;
		writeFileSync(join(dir, 'poetry.lock'), lock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('poetry', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('mylib'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('mylib')), JSON.stringify(unresolvedDependencies));
		assert.ok(generated.includes('requests==2.25.1'), generated);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("generateLockfileExport(poetry): a '[package.source]' header with a trailing inline TOML comment is still recognized, not treated as an unknown section", () => {
	const dir = tmpDir();
	try {
		const lock = `
[[package]]
name = "requests"
version = "2.25.1"

[[package]]
name = "mylib"
version = "0.1.0"

[package.source] # origin
type = "git"
url = "https://github.com/example/mylib.git"
`;
		writeFileSync(join(dir, 'poetry.lock'), lock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('poetry', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('mylib'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('mylib')), JSON.stringify(unresolvedDependencies));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('generateLockfileExport(poetry): a package source table written with spaces around its dotted name or in an inline table is still a source', () => {
	for (const sourceSpelling of [
		'[ package . source ]\ntype = "legacy"\nurl = "https://private.example/simple"',
		'[package."source"]\nurl = "https://private.example/simple"',
		'[package.\'source\']\nreference = "private"',
		'[ package.source ] # origin\nurl = "https://private.example/simple"',
	]) {
		const dir = tmpDir();
		try {
			writeFileSync(join(dir, 'poetry.lock'), `[[package]]\nname = "requests"\nversion = "2.25.1"\n\n[[package]]\nname = "mylib"\nversion = "0.1.0"\n\n${sourceSpelling}\n`);
			const { requirementsPath, unresolvedDependencies } = generateLockfileExport('poetry', dir, dir);
			assert.equal(readFileSync(requirementsPath, 'utf8'), 'requests==2.25.1\n', sourceSpelling);
			assert.ok(unresolvedDependencies.some(d => d.startsWith('mylib: ')), `${sourceSpelling}: ${JSON.stringify(unresolvedDependencies)}`);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
});

test("generateLockfileExport(poetry): a poetry.lock entry with a 'markers' (environment-marker) condition is excluded, not exported as an unconditional pin", () => {
	const dir = tmpDir();
	try {
		const lock = `
[[package]]
name = "requests"
version = "2.25.1"

[[package]]
name = "colorama"
version = "0.4.4"
markers = "sys_platform == 'win32'"
`;
		writeFileSync(join(dir, 'poetry.lock'), lock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('poetry', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('colorama'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('colorama')), JSON.stringify(unresolvedDependencies));
		assert.ok(generated.includes('requests==2.25.1'), generated);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("generateLockfileExport(pipenv): an entry whose 'index' resolves (via _meta.sources) to the standard PyPI url is plain PyPI, NOT a private index", () => {
	const dir = tmpDir();
	try {
		const pipfileLock = JSON.stringify({
			_meta: { sources: [{ name: 'pypi', url: 'https://pypi.org/simple', verify_ssl: true }] },
			default: { requests: { version: '==2.25.1', index: 'pypi', hashes: [] } },
		});
		writeFileSync(join(dir, 'Pipfile.lock'), pipfileLock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('pipenv', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(generated.includes('requests==2.25.1'), generated);
		assert.deepEqual(unresolvedDependencies, []);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a lockfile whose every package comes from another source refuses with that reason, not with "no pin"', () => {
	const dir = tmpDir();
	try {
		writeFileSync(join(dir, 'Pipfile.lock'), JSON.stringify({
			_meta: { sources: [{ name: 'internal', url: 'https://pkg.example.internal/simple' }] },
			default: { privatepkg: { version: '==1.0.0', index: 'internal' } },
		}));
		const result = generateLockfileExport('pipenv', dir, dir);
		assert.equal(result.includedNames.size, 0);
		assert.match(result.refusal ?? '', /a source other than PyPI/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("generateLockfileExport(pipenv): an entry whose 'index' resolves to a DIFFERENT (non-PyPI) url is still excluded as a secondary index", () => {
	const dir = tmpDir();
	try {
		const pipfileLock = JSON.stringify({
			_meta: { sources: [{ name: 'pypi', url: 'https://pypi.org/simple', verify_ssl: true }, { name: 'internal', url: 'https://pkg.example.internal/simple', verify_ssl: true }] },
			default: { privatepkg: { version: '==1.0.0', index: 'internal', hashes: [] } },
		});
		writeFileSync(join(dir, 'Pipfile.lock'), pipfileLock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('pipenv', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('privatepkg'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('privatepkg')), JSON.stringify(unresolvedDependencies));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('generateLockfileExport(pipenv): an index name that a private source shares with PyPI, in either order, is not PyPI', () => {
	for (const sources of [
		[{ name: 'shared', url: 'https://private.example/simple' }, { name: 'shared', url: 'https://pypi.org/simple' }],
		[{ name: 'shared', url: 'https://pypi.org/simple' }, { name: 'shared', url: 'https://private.example/simple' }],
	]) {
		const dir = tmpDir();
		try {
			writeFileSync(join(dir, 'Pipfile.lock'), JSON.stringify({ _meta: { sources }, default: { pkg: { version: '==1.0', index: 'shared' } } }));
			const { requirementsPath, unresolvedDependencies } = generateLockfileExport('pipenv', dir, dir);
			assert.ok(!readFileSync(requirementsPath, 'utf8').includes('pkg'), JSON.stringify(sources));
			assert.ok(unresolvedDependencies.some(d => d.startsWith('pkg: ')), JSON.stringify(unresolvedDependencies));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
});

test("generateLockfileExport(pipenv): a Pipfile.lock entry with both a 'url' and a 'version' is still excluded as a non-standard source", () => {
	const dir = tmpDir();
	try {
		const pipfileLock = JSON.stringify({
			default: {
				requests: { version: '==2.25.1', hashes: [] },
				wheel: { url: 'https://example.com/wheel-1.0-py3-none-any.whl', version: '==1.0' },
			},
		});
		writeFileSync(join(dir, 'Pipfile.lock'), pipfileLock);
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('pipenv', dir, dir);
		const generated = readFileSync(requirementsPath, 'utf8');
		assert.ok(!generated.includes('wheel'), generated);
		assert.ok(unresolvedDependencies.some(d => d.includes('wheel')), JSON.stringify(unresolvedDependencies));
		assert.ok(generated.includes('requests==2.25.1'), generated);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("findVersionUncertainPipRequirements: a pip 'wildcard match' pin (e.g. '==2.*') is a range, not an exact pin -- also recorded as version-uncertain", () => {
	const dir = tmpDir();
	try {
		const requirementsPath = join(dir, 'requirements.txt');
		writeFileSync(requirementsPath, 'django==2.*\n');
		const uncertain = findVersionUncertainPipRequirements(requirementsPath);
		assert.ok(uncertain.some(d => d.includes('django')), JSON.stringify(uncertain));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

// --- only checked exact pins (ISSUE-4070496962fd438d) --------------------------

/** A manifest folder and a separate output folder. */
function folders(): { root: string; manifest: string; out: string } {
	const root = tmpDir();
	const manifest = join(root, 'project');
	const out = join(root, 'out');
	mkdirSync(manifest);
	mkdirSync(out);
	return { root, manifest, out };
}

test('a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note', () => {
	const { root, manifest, out } = folders();
	try {
		const requirements = [
			'# comment',
			'requests==2.25.1',
			'flask [async] == 2.0.0  # trailing comment',
			'Django==4.2.1 \\',
			'    --hash=sha256:aaaa \\',
			'    --hash sha256:bbbb',
			'numpy>=1.20',
			'six==1.*',
			'colorama==0.4.4; sys_platform == "win32"',
			'./localpkg',
			'/abs/localpkg',
			'localdir/',
			'git+https://user:secret-token@host.example/repo.git',
			'https://user:secret-token@host.example/pkg.tar.gz',
			'privatelib @ https://user:secret-token@host.example/privatelib.tar.gz',
			'--index-url https://pypi.org/simple',
			'--extra-index-url=https://pypi.org/simple/',
			'-e ./editable',
			'-c constraints.txt',
			'--no-binary :all:',
			'evil==1.0 --config-settings=x=y',
			'requests===2.25.1',
			'-r more.txt  # included',
		].join('\n');
		writeFileSync(join(manifest, 'requirements.txt'), requirements);
		writeFileSync(join(manifest, 'constraints.txt'), 'fromconstraint==9.9\n');
		mkdirSync(join(manifest, 'sub'));
		writeFileSync(join(manifest, 'more.txt'), 'included==1.2.3\r\n--requirement=sub/deeper.txt\r\n');
		writeFileSync(join(manifest, 'sub', 'deeper.txt'), 'deeper==0.1.0\n-r ../more.txt\n./nested-local\n');

		const result = generatePipRequirementsExport(manifest, out);

		assert.equal(result.requirementsPath, join(out, 'requirements.txt'));
		assert.equal(readFileSync(result.requirementsPath, 'utf8'),
			'requests==2.25.1\nflask==2.0.0\nDjango==4.2.1\nincluded==1.2.3\ndeeper==0.1.0\n');
		assert.deepEqual([...result.includedNames].sort(), ['deeper', 'django', 'flask', 'included', 'requests']);
		assert.deepEqual(readdirSync(out), ['requirements.txt']);
		assert.equal(readFileSync(join(manifest, 'requirements.txt'), 'utf8'), requirements, 'the repository file is never rewritten');

		const notes = result.unresolvedDependencies;
		const has = (pattern: RegExp): boolean => notes.some(n => pattern.test(n));
		for (const pattern of [
			/^numpy: version-uncertain/, /^six: version-uncertain/, /^colorama: has an environment marker/,
			/^privatelib: names an address/, /^requests: version-uncertain/,
			/--index-url not applied/, /--extra-index-url not applied/, /-e not applied/, /-c not applied/, /--no-binary not applied/,
			/evil: version-uncertain/, /transitive dependencies were not resolved/,
		]) { assert.ok(has(pattern), `${pattern} in ${JSON.stringify(notes, null, 1)}`); }
		// ./localpkg, /abs/localpkg, localdir/, git+..., https://... and the nested ./nested-local.
		assert.equal(notes.filter(n => /an address or local path/.test(n)).length, 6, JSON.stringify(notes, null, 1));
		assert.ok(has(/^sub\/deeper\.txt entry 3: /), 'a note names the file and entry');
		assert.equal(notes.some(n => /secret-token|host\.example/.test(n)), false, 'no address or credential is repeated');
		assert.equal(notes.some(n => /fromconstraint/.test(n)), false);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('a poetry or Pipfile lock entry with a line break or path in its name or version adds no line', () => {
	const { root, manifest, out } = folders();
	try {
		const hostile = ['x\n./localpkg', './localpkg', 'a b', 'pkg #', 'https://host.example/pkg', '-e', 'pkg;os'];
		const badVersions = ['==\n1.0', '== 1.0', '==\t1.0', '==1.0\n', ' ==1.0', '==1.0\n./localpkg', '==1.0 --index-url=x', '>=1.0', '==./localpkg', '==https://host.example/x', '==1.*', '===1.0', ''];
		const entries: Record<string, { version: string }> = { good: { version: '==1.2.3' } };
		for (const name of hostile) { entries[name] = { version: '==1.0' }; }
		badVersions.forEach((version, i) => { entries[`bad${i}`] = { version }; });
		writeFileSync(join(manifest, 'Pipfile.lock'), JSON.stringify({ default: entries, develop: { broken: null } }));

		const pipenv = generateLockfileExport('pipenv', manifest, out);
		assert.equal(readFileSync(pipenv.requirementsPath, 'utf8'), 'good==1.2.3\n');
		assert.deepEqual([...pipenv.includedNames], ['good']);
		assert.equal(pipenv.unresolvedDependencies.length, hostile.length + badVersions.length);
		assert.equal(pipenv.unresolvedDependencies.some(n => n.includes('\n')), false, 'a note stays on one line');

		const poetryOut = join(root, 'poetry-out');
		mkdirSync(poetryOut);
		writeFileSync(join(manifest, 'poetry.lock'), [
			'[[package]]', 'name = "good"', 'version = "1.2.3"',
			'[[package]]', "name = './localpkg'", 'version = "1.0"',
			'[[package]]', 'name = "a b"', 'version = "1.0"',
			'[[package]]', 'name = "pathversion"', 'version = "1.0 ./localpkg"',
			'[[package]]', 'name = "urlversion"', 'version = "https://host.example/x"',
			'[[package]]', 'name = """', './localpkg', '"""', 'version = "1.0"',
			'[[package]]', 'name = "noversion"',
		].join('\n'));
		const poetry = generateLockfileExport('poetry', manifest, poetryOut);
		assert.equal(readFileSync(poetry.requirementsPath, 'utf8'), 'good==1.2.3\n');
		assert.equal(poetry.unresolvedDependencies.length, 6, JSON.stringify(poetry.unresolvedDependencies));
		assert.ok(poetry.unresolvedDependencies.some(n => n.startsWith('noversion: ')), 'an incomplete entry is recorded');

		// Content of a multi-line string, and keys of a sub-table, are never the package's own name or version.
		const hiddenOut = join(root, 'hidden-out');
		mkdirSync(hiddenOut);
		writeFileSync(join(manifest, 'poetry.lock'), [
			'[[package]]', 'name = """bad', "name = 'injected-name'", '"""', 'version = "1.0"',
			'[[package]]', "name = '''bad", 'name = "injected-literal"', "'''", 'version = "1.0"',
			'[[package]]', 'name = "versioned"', 'version = """9', 'version = "6.6.6"', '"""',
			'[[package]]', 'name = "described"', 'version = "2.0"', 'description = """text \\"""', '[[package]]', 'name = "injected-block"', 'version = "6.6.6"', 'quotes """',
			'[[package]]', 'name = "withdeps"', 'version = "3.0" # a comment with """',
			'[package.dependencies]', 'name = "injected-dependency"', 'version = "6.6.6"',
			'[[package]]', 'version = "4.0"', '[package.extras]', 'name = "injected-extra"',
		].join('\n'));
		const hidden = generateLockfileExport('poetry', manifest, hiddenOut);
		assert.equal(readFileSync(hidden.requirementsPath, 'utf8'), 'described==2.0\nwithdeps==3.0\n');
		assert.equal(hidden.unresolvedDependencies.length, 4, JSON.stringify(hidden.unresolvedDependencies));
		assert.equal(hidden.unresolvedDependencies.some(n => n.startsWith('injected')), false, JSON.stringify(hidden.unresolvedDependencies));
		assert.equal([...hidden.includedNames].some(n => n.includes('injected')), false);

		writeFileSync(join(manifest, 'poetry.lock'), ['[[package]]', 'name = "a"', 'version = "1"', 'description = """', '[[package]]', 'name = "b"', 'version = "2"'].join('\n'));
		assert.throws(() => generateLockfileExport('poetry', manifest, hiddenOut), /not valid TOML/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('an export never writes through a file or link already in the output folder', () => {
	const { root, manifest, out } = folders();
	try {
		writeFileSync(join(manifest, 'requirements.txt'), 'requests==2.25.1\n');
		const elsewhere = join(root, 'elsewhere.txt');
		writeFileSync(elsewhere, 'untouched\n');
		symlinkSync(elsewhere, join(out, 'requirements.txt'));
		assert.throws(() => generatePipRequirementsExport(manifest, out), /EEXIST/);
		assert.equal(readFileSync(elsewhere, 'utf8'), 'untouched\n');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

// --- a pin is only audited when its source is PyPI (code review of Story s1) ---

test('a package source other than PyPI, in any form or included file, stops every pin being exported', () => {
	const secret = 'https://user:secret-token@host.example/simple';
	const cases: Record<string, Record<string, string>> = {
		'index url': { 'requirements.txt': `--index-url ${secret}\nrequests==2.25.1\n` },
		'extra index, joined': { 'requirements.txt': `requests==2.25.1\n--extra-index-url=${secret}\n` },
		'short, glued': { 'requirements.txt': `-i${secret}\nrequests==2.25.1\n` },
		'shortened name': { 'requirements.txt': `--extra-index ${secret}\nrequests==2.25.1\n` },
		'other name of the index option': { 'requirements.txt': `--pypi-url ${secret}\nrequests==2.25.1\n` },
		'second on one line': { 'requirements.txt': `--index-url https://pypi.org/simple --extra-index-url ${secret}\nrequests==2.25.1\n` },
		'quoted name': { 'requirements.txt': `"--index-url" ${secret}\nrequests==2.25.1\n` },
		'folder of packages': { 'requirements.txt': '-f ./wheels\nrequests==2.25.1\n' },
		'no index': { 'requirements.txt': '--no-index\nrequests==2.25.1\n' },
		'plain http': { 'requirements.txt': '-i http://pypi.org/simple\nrequests==2.25.1\n' },
		'variable': { 'requirements.txt': '-i ${INDEX_URL}\nrequests==2.25.1\n' },
		'after a comment ending in a backslash': { 'requirements.txt': `# note \\\n--index-url ${secret}\nrequests==2.25.1\n` },
		'byte order mark before the option': { 'requirements.txt': `\uFEFF-i ${secret}\nrequests==2.25.1\n` },
		'carriage return only': { 'requirements.txt': `requests==2.25.1\r-i ${secret}\r` },
		'included file': { 'requirements.txt': '-r more.txt\n', 'more.txt': `-i ${secret}\nrequests==2.25.1\n` },
		'constraint of a constraint': { 'requirements.txt': 'requests==2.25.1\n-c one.txt\n', 'one.txt': '--constraint=two.txt\n', 'two.txt': `-i ${secret}\n` },
		'quoted include': { 'requirements.txt': 'requests==2.25.1\n-r "more.txt"\n', 'more.txt': `-i ${secret}\n` },
		'single-quoted constraint': { 'requirements.txt': "requests==2.25.1\n--constraint='more.txt'\n", 'more.txt': `-i ${secret}\n` },
		'abbreviated include': { 'requirements.txt': 'requests==2.25.1\n--requiremen more.txt\n', 'more.txt': `-i ${secret}\n` },
		'abbreviated constraint, joined': { 'requirements.txt': 'requests==2.25.1\n--constr=more.txt\n', 'more.txt': `-i ${secret}\n` },
		'include after another option on the line': { 'requirements.txt': 'requests==2.25.1\n--prefer-binary -r more.txt\n', 'more.txt': `-i ${secret}\n` },
		'two includes on one line': { 'requirements.txt': 'requests==2.25.1\n-r clean.txt -c more.txt\n', 'clean.txt': 'six==1.16.0\n', 'more.txt': `-i ${secret}\n` },
		'quoted name with a space': { 'requirements.txt': 'requests==2.25.1\n-r "my file.txt"\n', 'my file.txt': `-i ${secret}\n` },
		'escaped quote in a quoted include': { 'requirements.txt': 'requests==2.25.1\n-r "a\\"b.txt"\n', 'a"b.txt': `-i ${secret}\n`, 'a\\"b.txt': 'six==1.16.0\n' },
		'no-break space inside an include name': { 'requirements.txt': 'requests==2.25.1\n-r safe\u00a0private.txt\n', 'safe': 'six==1.16.0\n', 'safe\u00a0private.txt': `-i ${secret}\n` },
		'option name built from an environment variable': { 'requirements.txt': 'requests==2.25.1\n--${INDEX_KIND} https://private.example/simple\n' },
		'include that does not exist': { 'requirements.txt': 'requests==2.25.1\n-r missing.txt\n' },
		'remote include': { 'requirements.txt': `requests==2.25.1\n-r ${secret}/more.txt\n` },
		'not plain text': { 'requirements.txt': 'requests==2.25.1\n-r wide.txt\n', 'wide.txt': '-\0i\0' },
	};
	for (const [name, files] of Object.entries(cases)) {
		const { root, manifest, out } = folders();
		try {
			for (const [file, content] of Object.entries(files)) { writeFileSync(join(manifest, file), content); }
			const result = generatePipRequirementsExport(manifest, out);
			assert.equal(readFileSync(result.requirementsPath, 'utf8'), '', name);
			assert.equal(result.includedNames.size, 0, name);
			assert.match(result.refusal ?? '', /a package source other than PyPI/, name);
			assert.ok(result.unresolvedDependencies.some(n => /transitive dependencies were not resolved/.test(n)), name);
			{
				assert.ok(result.unresolvedDependencies.includes('requests: its source is not established as PyPI -- not audited'), `${name}: ${JSON.stringify(result.unresolvedDependencies)}`);
			}
			assert.equal(result.unresolvedDependencies.some(n => /secret-token|host\.example/.test(n)), false, name);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	}
});

test('every line of a requirements file is read whatever ends it, and every pin of a refused export is recorded', () => {
	const { root, manifest, out } = folders();
	try {
		// Lines ended by carriage returns, form feeds and the Unicode separators, as Python's splitlines ends them.
		writeFileSync(join(manifest, 'requirements.txt'), 'one==1.0\rtwo==2.0\x0cthree==3.0\u2028four>=4\u2029--index-url https://private.example/simple\x85');
		const result = generatePipRequirementsExport(manifest, out);
		assert.equal(readFileSync(result.requirementsPath, 'utf8'), '');
		for (const name of ['one', 'two', 'three']) {
			assert.ok(result.unresolvedDependencies.includes(`${name}: its source is not established as PyPI -- not audited`), `${name}: ${JSON.stringify(result.unresolvedDependencies)}`);
		}
		assert.ok(result.unresolvedDependencies.some(n => /^four: version-uncertain/.test(n)), JSON.stringify(result.unresolvedDependencies));
		// A comment ending in a backslash does not continue: the line after it is its own entry.
		writeFileSync(join(manifest, 'requirements.txt'), '# note \\\nrequests==2.25.1\n# another \\\nfour>=4\n--index-url https://private.example/simple\n');
		mkdirSync(join(root, 'out3'));
		const afterComment = generatePipRequirementsExport(manifest, join(root, 'out3'));
		assert.ok(afterComment.unresolvedDependencies.includes('requests: its source is not established as PyPI -- not audited'), JSON.stringify(afterComment.unresolvedDependencies));
		assert.ok(afterComment.unresolvedDependencies.some(n => /^four: version-uncertain/.test(n)), JSON.stringify(afterComment.unresolvedDependencies));
		// An option that shares a line with an include is recorded like any other option.
		writeFileSync(join(manifest, 'requirements.txt'), 'requests==2.25.1\n--prefer-binary -r more.txt\n');
		writeFileSync(join(manifest, 'more.txt'), 'six==1.16.0\n');
		mkdirSync(join(root, 'out2'));
		const shared = generatePipRequirementsExport(manifest, join(root, 'out2'));
		assert.ok(shared.unresolvedDependencies.some(n => /--prefer-binary not applied/.test(n)), JSON.stringify(shared.unresolvedDependencies));
		assert.ok(shared.includedNames.has('six') && shared.includedNames.has('requests'));
		// So is a constraint on the line of an include.
		writeFileSync(join(manifest, 'requirements.txt'), '-r more.txt -c constraints.txt\n');
		writeFileSync(join(manifest, 'constraints.txt'), 'six<2\n');
		mkdirSync(join(root, 'out4'));
		const both = generatePipRequirementsExport(manifest, join(root, 'out4'));
		assert.ok(both.unresolvedDependencies.some(n => /-c not applied/.test(n)), JSON.stringify(both.unresolvedDependencies));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('PyPI named as the index, and options that name no source, leave the pins', () => {
	const { root, manifest, out } = folders();
	try {
		writeFileSync(join(manifest, 'requirements.txt'), [
			'-i https://pypi.org/simple', '--index-url="https://pypi.org/simple/"', '--prefer-binary', '--pre', '--no-binary :all:',
			'# --index-url https://host.example/simple', 'requests==2.25.1 --hash=sha256:aaaa',
		].join('\n'));
		const result = generatePipRequirementsExport(manifest, out);
		assert.equal(readFileSync(result.requirementsPath, 'utf8'), 'requests==2.25.1\n');
		assert.equal(result.refusal, undefined);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('a Pipfile.lock naming an index other than PyPI exports only the entries that say they came from PyPI', () => {
	const dir = tmpDir();
	try {
		writeFileSync(join(dir, 'Pipfile.lock'), JSON.stringify({
			_meta: { sources: [{ name: 'internal', url: 'https://pkg.example.internal/simple' }, { name: 'pypi', url: 'https://pypi.org/simple' }] },
			default: { unstated: { version: '==1.0.0' }, stated: { version: '==2.0.0', index: 'pypi' }, private: { version: '==3.0.0', index: 'internal' } },
		}));
		const { requirementsPath, unresolvedDependencies } = generateLockfileExport('pipenv', dir, dir);
		assert.equal(readFileSync(requirementsPath, 'utf8'), 'stated==2.0.0\n');
		assert.ok(unresolvedDependencies.some(d => d.startsWith('unstated: its package index is not stated')), JSON.stringify(unresolvedDependencies));
		assert.ok(unresolvedDependencies.some(d => d.startsWith('private: ')), JSON.stringify(unresolvedDependencies));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
