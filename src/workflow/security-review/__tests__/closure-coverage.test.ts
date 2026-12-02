/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t4: verifyManagerClosureCoverage.
 * Run: npx tsx --test src/workflow/security-review/__tests__/closure-coverage.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { verifyManagerClosureCoverage } from '../dependency-advisories.js';

function tmpRepo(): string {
	return mkdtempSync(join(tmpdir(), 'insrc-closure-'));
}

test("verifyManagerClosureCoverage: a closure fully contained in targets.entries -> covered:true", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(result.covered, true, JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a closure referencing a file outside targets.entries -> covered:false with missing listed", async () => {
	const repo = tmpRepo();
	try {
		mkdirSync(join(repo, 'reqs'));
		writeFileSync(join(repo, 'requirements.txt'), '-r reqs/dev.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'reqs', 'dev.txt'), 'pytest==7.0.0\n');
		// Only the top-level file is in scope; reqs/dev.txt is NOT.
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(result.covered, false);
		assert.ok(!result.covered && result.missing.includes('reqs/dev.txt'), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: re-resolves the closure fresh on each call -- two calls in a row after a file is added return different results", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		const targets = { entries: [{ path: 'requirements.txt' }] };
		const before = await verifyManagerClosureCoverage(repo, targets, 'pip', repo);
		assert.equal(before.covered, true, JSON.stringify(before));

		// Add a nested reference AFTER the first call, pointing outside the pinned scope.
		writeFileSync(join(repo, 'requirements.txt'), '-r more.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\n');
		const after = await verifyManagerClosureCoverage(repo, targets, 'pip', repo);
		assert.equal(after.covered, false);
		assert.ok(!after.covered && after.missing.includes('more.txt'), JSON.stringify(after));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: never mutates targets.entries', async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		const targets = { entries: [{ path: 'requirements.txt' }] };
		const before = JSON.stringify(targets);
		await verifyManagerClosureCoverage(repo, targets, 'pip', repo);
		assert.equal(JSON.stringify(targets), before);
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a '-r' line with a trailing inline comment still resolves to the real referenced file, not the comment text", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r more.txt  # dev deps\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\n');
		const missingBoth = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(missingBoth.covered, false);
		assert.ok(!missingBoth.covered && missingBoth.missing.includes('more.txt'), JSON.stringify(missingBoth));
		assert.ok(!missingBoth.covered && !missingBoth.missing.some(m => m.includes('#')), 'must never report the comment text as a path');

		const fullyScoped = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }, { path: 'more.txt' }] }, 'pip', repo);
		assert.equal(fullyScoped.covered, true, JSON.stringify(fullyScoped));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a '-r' directive split across a trailing-backslash line continuation still resolves to the real referenced file, not a literal backslash path", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r \\\nmore.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\n');
		const missing = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(missing.covered, false);
		assert.ok(!missing.covered && missing.missing.includes('more.txt'), JSON.stringify(missing));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a '-r' line continuation still resolves correctly when the file uses CRLF line endings", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r \\\r\nmore.txt\r\nflask==2.0.0\r\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\r\n');
		const missing = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(missing.covered, false);
		assert.ok(!missing.covered && missing.missing.includes('more.txt'), JSON.stringify(missing));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a compact '-rfile' (glued, no space) reference is still resolved, not just the spaced '-r file' form", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-rmore.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\n');
		const missing = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(missing.covered, false);
		assert.ok(!missing.covered && missing.missing.includes('more.txt'), JSON.stringify(missing));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: pip's long '--requirement'/'--constraint' forms (spaced or '=') are resolved just like '-r'/'-c'", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '--requirement more.txt\n--constraint=constraints.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'pytest==7.0.0\n');
		writeFileSync(join(repo, 'constraints.txt'), 'flask==2.0.0\n');
		const missing = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(missing.covered, false);
		assert.ok(!missing.covered && missing.missing.includes('more.txt') && missing.missing.includes('constraints.txt'), JSON.stringify(missing));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: a -r reference to a file that does not exist on disk is still reported missing, never silently dropped from the closure', async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r does-not-exist.txt\nflask==2.0.0\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.equal(result.covered, false);
		assert.ok(!result.covered && result.missing.includes('does-not-exist.txt'), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a go package directory literally named 'build' or 'dist' is still part of the closure (those are not reserved Go names)", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		mkdirSync(join(repo, 'build'));
		writeFileSync(join(repo, 'build', 'real.go'), 'package build\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }] }, 'go', repo);
		assert.equal(result.covered, false);
		assert.ok(!result.covered && result.missing.includes(join('build', 'real.go')), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a go module's closure also covers assembly (.s) and cgo (.c/.h) source files, not just .go", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		writeFileSync(join(repo, 'main.go'), 'package main\n');
		writeFileSync(join(repo, 'asm.s'), '// assembly\n');
		writeFileSync(join(repo, 'cgo.c'), '// cgo\n');
		writeFileSync(join(repo, 'cgo.h'), '// cgo header\n');
		const fullyScoped = await verifyManagerClosureCoverage(
			repo,
			{ entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }, { path: 'asm.s' }, { path: 'cgo.c' }, { path: 'cgo.h' }] },
			'go',
			repo,
		);
		assert.equal(fullyScoped.covered, true, JSON.stringify(fullyScoped));

		const missingCgo = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }, { path: 'asm.s' }] }, 'go', repo);
		assert.equal(missingCgo.covered, false);
		assert.ok(!missingCgo.covered && missingCgo.missing.includes('cgo.c') && missingCgo.missing.includes('cgo.h'), JSON.stringify(missingCgo));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a go module's closure also covers //go:embed-referenced files", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		writeFileSync(join(repo, 'main.go'), 'package main\n\n//go:embed assets/logo.png\nvar logo []byte\n');
		mkdirSync(join(repo, 'assets'));
		writeFileSync(join(repo, 'assets', 'logo.png'), 'fake-png-bytes');
		const fullyScoped = await verifyManagerClosureCoverage(
			repo,
			{ entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }, { path: join('assets', 'logo.png') }] },
			'go',
			repo,
		);
		assert.equal(fullyScoped.covered, true, JSON.stringify(fullyScoped));

		const missingEmbed = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }] }, 'go', repo);
		assert.equal(missingEmbed.covered, false);
		assert.ok(!missingEmbed.covered && missingEmbed.missing.includes(join('assets', 'logo.png')), JSON.stringify(missingEmbed));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a '//go:embed <directory>' directive (no wildcard) embeds every file under that directory recursively, not the directory entry itself", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		writeFileSync(join(repo, 'main.go'), 'package main\n\n//go:embed assets\nvar assets embed.FS\n');
		mkdirSync(join(repo, 'assets'));
		mkdirSync(join(repo, 'assets', 'nested'));
		writeFileSync(join(repo, 'assets', 'logo.png'), 'fake-png-bytes');
		writeFileSync(join(repo, 'assets', 'nested', 'icon.png'), 'fake-icon-bytes');
		const fullyScoped = await verifyManagerClosureCoverage(
			repo,
			{
				entries: [
					{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' },
					{ path: join('assets', 'logo.png') }, { path: join('assets', 'nested', 'icon.png') },
				],
			},
			'go',
			repo,
		);
		assert.equal(fullyScoped.covered, true, JSON.stringify(fullyScoped));

		const missingNested = await verifyManagerClosureCoverage(
			repo,
			{ entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }, { path: join('assets', 'logo.png') }] },
			'go',
			repo,
		);
		assert.equal(missingNested.covered, false);
		assert.ok(!missingNested.covered && missingNested.missing.includes(join('assets', 'nested', 'icon.png')), JSON.stringify(missingNested));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a go module's closure covers ANY file extension, not just a fixed cgo/embed allowlist (e.g. an Objective-C .m file)", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		writeFileSync(join(repo, 'bridge.m'), '// objective-c\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }] }, 'go', repo);
		assert.equal(result.covered, false);
		assert.ok(!result.covered && result.missing.includes('bridge.m'), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test("verifyManagerClosureCoverage: a go module's closure covers files under 'vendor/' too (go build compiles a vendored dependency when present)", async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		mkdirSync(join(repo, 'vendor'));
		writeFileSync(join(repo, 'vendor', 'dep.go'), 'package dep\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }] }, 'go', repo);
		assert.equal(result.covered, false);
		assert.ok(!result.covered && result.missing.includes(join('vendor', 'dep.go')), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: a go module closure covers every .go source file under manifestDir', async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'go.mod'), 'module example.com/x\n');
		writeFileSync(join(repo, 'go.sum'), '');
		writeFileSync(join(repo, 'main.go'), 'package main\n');
		const fullyScoped = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }, { path: 'main.go' }] }, 'go', repo);
		assert.equal(fullyScoped.covered, true, JSON.stringify(fullyScoped));

		const underScoped = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'go.mod' }, { path: 'go.sum' }] }, 'go', repo);
		assert.equal(underScoped.covered, false);
		assert.ok(!underScoped.covered && underScoped.missing.includes('main.go'));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: an include outside the targets is reported but never opened, so nothing it names is discovered', async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r more.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), '-r deeper.txt\npytest==7.0.0\n');
		writeFileSync(join(repo, 'deeper.txt'), 'requests==2.0.0\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.ok(!result.covered && result.missing.includes('more.txt'), JSON.stringify(result));
		assert.ok(!result.covered && !result.missing.includes('deeper.txt'), 'the walk must not have read more.txt: ' + JSON.stringify(result));
		// Once the include is a target it is read, and what it names is discovered.
		const widened = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }, { path: 'more.txt' }] }, 'pip', repo);
		assert.ok(!widened.covered && widened.missing.includes('deeper.txt') && !widened.missing.includes('more.txt'), JSON.stringify(widened));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: a target include that is a link or not a plain file is not opened and is reported as not covered', async () => {
	const repo = tmpRepo();
	const outside = tmpRepo();
	try {
		writeFileSync(join(outside, 'elsewhere.txt'), '-r secret.txt\n');
		writeFileSync(join(outside, 'secret.txt'), 'requests==2.0.0\n');
		symlinkSync(join(outside, 'elsewhere.txt'), join(repo, 'linked.txt'));
		execFileSync('mkfifo', [join(repo, 'pipe.txt')]);
		writeFileSync(join(repo, 'requirements.txt'), '-r linked.txt\n-r pipe.txt\nflask==2.0.0\n');
		const entries = [{ path: 'requirements.txt' }, { path: 'linked.txt' }, { path: 'pipe.txt' }];
		const result = await verifyManagerClosureCoverage(repo, { entries }, 'pip', repo);
		assert.ok(!result.covered, JSON.stringify(result));
		assert.ok(!result.covered && result.missing.includes('linked.txt') && result.missing.includes('pipe.txt'), JSON.stringify(result));
		assert.ok(!result.covered && !result.missing.some(m => m.includes('secret')), JSON.stringify(result));
	} finally {
		rmSync(repo, { recursive: true, force: true });
		rmSync(outside, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: the pip snapshot holds exactly the files that were admitted and read, and the export takes its text from it', async () => {
	const repo = tmpRepo();
	try {
		writeFileSync(join(repo, 'requirements.txt'), '-r in.txt\n-r out.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'in.txt'), 'six==1.16.0\n');
		writeFileSync(join(repo, 'out.txt'), '--index-url https://private.example/simple\nsecret==1.0\n');
		const result = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }, { path: 'in.txt' }] }, 'pip', repo);
		assert.equal(result.covered, false);
		// The out-of-scope include is never read, so nothing about it reaches a snapshot.
		const { readRequirementsSnapshot } = await import('../dependency-advisories.js');
		const snapshot = readRequirementsSnapshot(join(repo, 'requirements.txt'), new Set([join(repo, 'requirements.txt'), join(repo, 'in.txt')]));
		assert.deepEqual([...snapshot.files.keys()].map(f => f.slice(repo.length + 1)).sort(), ['in.txt', 'requirements.txt']);
		assert.deepEqual(snapshot.reached.map(f => f.slice(repo.length + 1)), ['requirements.txt', 'in.txt', 'out.txt']);
		// The export, given that snapshot, treats the unread include as unreadable and opens nothing itself.
		const { generatePipRequirementsExport } = await import('../lockfile-export.js');
		const out = mkdtempSync(join(tmpdir(), 'insrc-closure-out-'));
		try {
			const exported = generatePipRequirementsExport(repo, out, snapshot);
			assert.ok(exported.unresolvedDependencies.some(n => /the included file could not be read/.test(n)), JSON.stringify(exported.unresolvedDependencies));
			assert.ok(exported.refusal !== undefined, 'an include whose sources are unknown refuses the export');
			assert.equal(exported.includedNames.size, 0);
		} finally { rmSync(out, { recursive: true, force: true }); }

		// An include that only a physical-line reading finds (after a comment ending in a backslash) is part of the same walk.
		writeFileSync(join(repo, 'requirements.txt'), '# note \\\n-r hidden.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'hidden.txt'), 'six==1.16.0\n');
		const both = readRequirementsSnapshot(join(repo, 'requirements.txt'));
		assert.ok(both.reached.some(f => f.endsWith('hidden.txt')), JSON.stringify(both.reached));
		const covered = await verifyManagerClosureCoverage(repo, { entries: [{ path: 'requirements.txt' }] }, 'pip', repo);
		assert.ok(!covered.covered && covered.missing.includes('hidden.txt'), JSON.stringify(covered));
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('verifyManagerClosureCoverage: a continued include with every real file declared as a target is covered, and the export reads it', async () => {
	const repo = tmpRepo();
	try {
		// '-r \<newline>more.txt' is one directive naming more.txt; its first physical fragment names no file.
		writeFileSync(join(repo, 'requirements.txt'), '-r \\\nmore.txt\nflask==2.0.0\n');
		writeFileSync(join(repo, 'more.txt'), 'six==1.16.0\n');
		const entries = [{ path: 'requirements.txt' }, { path: 'more.txt' }];
		const covered = await verifyManagerClosureCoverage(repo, { entries }, 'pip', repo);
		assert.equal(covered.covered, true, JSON.stringify(covered));
		const { generatePipRequirementsExport } = await import('../lockfile-export.js');
		const out = mkdtempSync(join(tmpdir(), 'insrc-closure-out-'));
		try {
			const exported = covered.covered ? generatePipRequirementsExport(repo, out, covered.requirements) : undefined;
			assert.deepEqual([...(exported?.includedNames ?? [])].sort(), ['flask', 'six']);
		} finally { rmSync(out, { recursive: true, force: true }); }
		// The same with Windows line ends.
		writeFileSync(join(repo, 'requirements.txt'), '-r \\\r\nmore.txt\r\nflask==2.0.0\r\n');
		assert.equal((await verifyManagerClosureCoverage(repo, { entries }, 'pip', repo)).covered, true);
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});
