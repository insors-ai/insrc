/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t6: collectDependencyAdvisories.
 * Run: npx tsx --test src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, appendFileSync, unlinkSync, existsSync, readdirSync, readFileSync, realpathSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

import { registerGitTools } from '../../../daemon/tools/builtins/git/index.js';
import { savedAnalysisExecution } from '../../../analyze/connection-access.js';
import { runInStepContext } from '../../../shared/step-context.js';
import { collectDependencyAdvisories, _setPkgAuditExecuteForTests, _setConfigGetForTests } from '../collect-dependency-advisories.js';
import { pkgAuditTool, registerPkgTools, _setPkgAuditShellForTests } from '../../../daemon/tools/builtins/pkg/index.js';
import { executeTool } from '../../../daemon/tools/executor.js';
import { assembleSecurityReport } from '../run-security-review.js';
import { _setContentIdentityDepsForTests } from '../content-identity.js';
import type { ToolInput, ToolResult } from '../../../daemon/tools/types.js';
import type { ShellResult } from '../../../daemon/tools/shell-helper.js';

// computeContentIdentity (called by collectDependencyAdvisories) resolves HEAD
// through the shared executeTool dispatcher (git_rev_parse), not a raw git
// subprocess -- the tool must be registered before any test in this file runs.
registerGitTools();
// One test runs the real pkg_audit tool through the same dispatcher.
registerPkgTools();

function initRepo(): string {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-collect-advisories-'));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
	execFileSync('git', ['config', 'user.name', 'test'], { cwd: repo });
	writeFileSync(join(repo, 'app.ts'), 'export const x = 1;\n');
	execFileSync('git', ['add', '.'], { cwd: repo });
	execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: repo });
	return repo;
}

function treatAsRegistered(repoPath: string): void {
	_setContentIdentityDepsForTests(async candidate => candidate === repoPath);
}

function okResult(data: { manager: string; exitCode: number | null; parsed: unknown; stdout?: string; stderr?: string }): ToolResult {
	return { output: 'ok', format: 'text', success: true, data: { stdout: '', stderr: '', ...data } };
}

function spawnErrorResult(message: string): ToolResult {
	return { output: message, format: 'text', success: false, error: message };
}

function shellOk(stdout: string): ShellResult {
	return { stdout, stderr: '', code: 0, spawnError: false, timedOut: false, stdoutTruncated: false };
}

// Every test in this file exercises collectDependencyAdvisories' own
// orchestration, never the real npm/pnpm/yarn binary -- a fast, fixed
// default stub keeps the suite hermetic and deterministic (this codebase
// runs in environments that don't all guarantee npm on PATH); a test that
// cares about the actual configuredDestination value overrides it itself.
async function defaultConfigGetStub(): Promise<ShellResult> {
	return shellOk('https://registry.npmjs.org/\n');
}
_setConfigGetForTests(defaultConfigGetStub);

function cleanup(repo: string): void {
	_setPkgAuditExecuteForTests();
	_setConfigGetForTests(defaultConfigGetStub);
	_setContentIdentityDepsForTests();
	rmSync(repo, { recursive: true, force: true });
}

test('collectDependencyAdvisories: succeeds (and threads the exact trusted execution through) under a BOUND saved connection-execution context, not just unbound -- regression: both dispatcher calls (git_rev_parse via computeContentIdentity, pkg_audit) must carry it explicitly, never omit it', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		const saved = savedAnalysisExecution(repo);
		let capturedConnectionExecution: unknown;
		_setPkgAuditExecuteForTests(async (_input: ToolInput, deps) => {
			capturedConnectionExecution = deps.connectionExecution;
			return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } });
		});
		const result = await runInStepContext({ cwd: repo, connectionExecution: saved }, () =>
			collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] }));
		assert.equal(typeof result.contentIdentity, 'string');
		assert.equal(capturedConnectionExecution, saved);
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a generated requirementsPath (poetry) is ALWAYS invoked with noDeps:true, using the actual generated file', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'poetry.lock'), '[[package]]\nname = "requests"\nversion = "2.25.1"\n');
		const captured: ToolInput[] = [];
		_setPkgAuditExecuteForTests(async (input: ToolInput) => {
			captured.push(input);
			return okResult({ manager: 'poetry', exitCode: 0, parsed: { dependencies: [] } });
		});
		await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'poetry.lock' }] });
		assert.equal(captured.length, 1);
		assert.equal(captured[0]?.noDeps, true);
		const requirementsPath = captured[0]?.requirementsPath;
		assert.equal(typeof requirementsPath, 'string');
		assert.ok(String(requirementsPath).endsWith('requirements.txt'), String(requirementsPath));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a generated requirementsPath (pipenv) is ALWAYS invoked with noDeps:true, using the actual generated file', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'Pipfile.lock'), JSON.stringify({ default: { requests: { version: '==2.25.1', hashes: [] } } }));
		const captured: ToolInput[] = [];
		_setPkgAuditExecuteForTests(async (input: ToolInput) => {
			captured.push(input);
			return okResult({ manager: 'pipenv', exitCode: 0, parsed: { dependencies: [] } });
		});
		await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'Pipfile.lock' }] });
		assert.equal(captured.length, 1);
		assert.equal(captured[0]?.noDeps, true);
		const requirementsPath = captured[0]?.requirementsPath;
		assert.equal(typeof requirementsPath, 'string');
		assert.ok(String(requirementsPath).endsWith('requirements.txt'), String(requirementsPath));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: plain pip is audited from generated exact pins with noDeps, never the repository's own requirements.txt", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		const captured: { input: ToolInput; requirements: string }[] = [];
		_setPkgAuditExecuteForTests(async (input: ToolInput) => {
			captured.push({ input, requirements: readFileSync(String(input['requirementsPath']), 'utf8') });
			return okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [] } });
		});
		await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.equal(captured.length, 1);
		assert.equal(captured[0]?.input.noDeps, true);
		assert.notEqual(captured[0]?.input.requirementsPath, join(repo, 'requirements.txt'));
		assert.equal(captured[0]?.requirements, 'flask==2.0.0\n');
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a manager\'s closure is covered:true pre-audit and covered:true post-audit -> no effect on contentStable', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.equal(result.contentStable, true);
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a manager\'s closure is covered:true pre-audit but covered:false post-audit (a new file appeared during the audit and was never removed) -> contentStable:false, the manager\'s own results are still returned', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		_setPkgAuditExecuteForTests(async () => {
			// Simulate a file appearing mid-audit: the closure grows to include
			// extra.txt, which is never added to targets.entries.
			writeFileSync(join(repo, 'extra.txt'), 'pytest==7.0.0\n');
			appendFileSync(join(repo, 'requirements.txt'), '-r extra.txt\n');
			return okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'flask', version: '2.0.0', vulns: [{ id: 'PYSEC-1', fix_versions: ['2.0.1'] }] }] } });
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.equal(result.contentStable, false);
		assert.ok(result.matches.some(m => m.coordinate.startsWith('pip:flask@')), JSON.stringify(result.matches));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a targets.entries file is deleted between the pre- and post-collection computeContentIdentity calls -> contentStable:false, no exception escapes collectDependencyAdvisories', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => {
			unlinkSync(join(repo, 'app.ts'));
			return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } });
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.equal(result.contentStable, false);
	} finally {
		writeFileSync(join(repo, 'app.ts'), 'export const x = 1;\n');
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: the FIRST computeContentIdentity call fails its own repoPath-level precondition -> the error DOES propagate (distinct from the second-call case)", async () => {
	const repo = initRepo();
	_setContentIdentityDepsForTests(async () => false);
	try {
		await assert.rejects(() => collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }] }));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a cleanly-audited coordinate with no advisory match -> appears in queriedCoordinates only', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'flask', version: '2.0.0', vulns: [] }] } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.queriedCoordinates.includes('pip:flask@2.0.0'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.matches.some(m => m.coordinate === 'pip:flask@2.0.0'), JSON.stringify(result.matches));
		assert.ok(!result.unresolvedDependencies.some(d => d.includes('flask')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: pkg_audit spawnError for a manager still checks post-audit closure coverage, not just pre-audit", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		_setPkgAuditExecuteForTests(async () => {
			// The closure grows mid-"audit" even though the audit itself failed to spawn.
			writeFileSync(join(repo, 'extra.txt'), 'pytest==7.0.0\n');
			appendFileSync(join(repo, 'requirements.txt'), '-r extra.txt\n');
			return spawnErrorResult('pip-audit not found: ENOENT');
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.unavailableSources.some(s => s.includes('pip')), JSON.stringify(result.unavailableSources));
		assert.equal(result.contentStable, false, 'the post-audit closure regression must still be caught after a spawnError');
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a version-uncertain pip pin is recorded in unresolvedDependencies as an input-fidelity gap, alongside (not instead of) the actually-audited coordinate in queriedCoordinates', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask>=2.0.0\nrequests==2.25.1\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'requests', version: '2.25.1', vulns: [] }] } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.unresolvedDependencies.some(d => d.toLowerCase().includes('flask')), JSON.stringify(result.unresolvedDependencies));
		// The range is never audited; the exact pin beside it is.
		assert.deepEqual(result.queriedCoordinates, ['pip:requests@2.25.1']);
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: a confirmed match is NEVER suppressed because an UNRELATED manager's directory recorded an unresolved gap for the same bare package name (different ecosystems can share a name without being the same coordinate)", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		// npm (at the repo root) reports a REAL confirmed vulnerability for its
		// own 'flask'-named package; a pip requirements.txt in a subdirectory
		// uses an unpinned range for PyPI's unrelated 'flask' package, recording
		// an input-fidelity gap. The two are different packages in different
		// ecosystems and must never be conflated.
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: { '': { name: 'root', version: '1.0.0' }, 'node_modules/flask': { version: '2.0.0', resolved: 'https://registry.npmjs.org/flask/-/flask-2.0.0.tgz' } },
		}));
		mkdirSync(join(repo, 'sub'));
		writeFileSync(join(repo, 'sub', 'requirements.txt'), 'flask>=2.0.0\n');
		execFileSync('git', ['add', '.'], { cwd: repo });
		execFileSync('git', ['commit', '-q', '-m', 'add managers'], { cwd: repo });
		_setPkgAuditExecuteForTests(async (input: ToolInput) => {
			if (input['manager'] === 'npm') {
				return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: { flask: { range: '2.0.0', nodes: ['node_modules/flask'], via: [{ source: 1, severity: 'high', url: 'https://example.com/advisory' }] } } } });
			}
			return okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [] } });
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }, { path: 'sub/requirements.txt' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'npm:flask@2.0.0'), JSON.stringify(result.matches));
		assert.ok(result.unresolvedDependencies.some(d => d.toLowerCase().includes('flask')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: a pip-audit dependency entry with no 'vulns' key at all, alongside one with an exact-pin match, both reconcile correctly (regression for unresolvedCoordinates carrying the full coordinate instead of a bare name)", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\nrequests==2.25.1\n');
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'pip', exitCode: 0,
			parsed: { dependencies: [{ name: 'flask', version: '2.0.0' }, { name: 'requests', version: '2.25.1', vulns: [{ id: 'PYSEC-1' }] }] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.unresolvedDependencies.some(d => d.toLowerCase().startsWith('pip:flask@')), JSON.stringify(result.unresolvedDependencies));
		assert.ok(result.matches.some(m => m.coordinate === 'pip:requests@2.25.1'), JSON.stringify(result.matches));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: the exact same coordinate reported BOTH clean and as a match (duplicate/conflicting entries) is kept only in matches, never also in queriedCoordinates', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'requests==2.25.1\n');
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'pip', exitCode: 0,
			parsed: { dependencies: [
				{ name: 'requests', version: '2.25.1', vulns: [{ id: 'PYSEC-1' }] },
				{ name: 'requests', version: '2.25.1', vulns: [] },
			] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'pip:requests@2.25.1'), JSON.stringify(result.matches));
		assert.ok(!result.queriedCoordinates.includes('pip:requests@2.25.1'), JSON.stringify(result.queriedCoordinates));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: an npm audit entry whose 'via' names only OTHER vulnerable packages (no advisory objects of its own) is unresolved, never reported as cleanly audited", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			// npm's own "transitively vulnerable via another package" shape:
			// via contains only a bare dependency-name STRING, no advisory object.
			parsed: { vulnerabilities: { lodash: { range: '4.0.0', via: ['some-other-package'] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(!result.queriedCoordinates.some(c => c.startsWith('npm:lodash@')), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.matches.some(m => m.coordinate.startsWith('npm:lodash@')), JSON.stringify(result.matches));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('npm:lodash@4.0.0')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: duplicate raw entries for the SAME coordinate -- one with no 'vulns' key (unresolved) and one with a confirmed vuln (match) -- reconcile to the match, never also unresolved", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'requests==2.25.1\n');
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'pip', exitCode: 0,
			parsed: { dependencies: [
				{ name: 'requests', version: '2.25.1' },
				{ name: 'requests', version: '2.25.1', vulns: [{ id: 'PYSEC-1' }] },
			] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'pip:requests@2.25.1'), JSON.stringify(result.matches));
		assert.ok(!result.unresolvedDependencies.some(d => d.includes('pip:requests@2.25.1')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: duplicate raw entries for the SAME coordinate -- one with no 'vulns' key (unresolved) and one cleanly audited -- reconcile to clean, never also unresolved", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'requests==2.25.1\n');
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'pip', exitCode: 0,
			parsed: { dependencies: [
				{ name: 'requests', version: '2.25.1' },
				{ name: 'requests', version: '2.25.1', vulns: [] },
			] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(result.queriedCoordinates.includes('pip:requests@2.25.1'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.unresolvedDependencies.some(d => d.includes('pip:requests@2.25.1')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm audit only reports VULNERABLE packages -- a package in package-lock.json's own inventory that audit never flagged is still accounted for in queriedCoordinates", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: {
				'': {},
				'node_modules/lodash': { version: '4.17.21' },
				'node_modules/leftpad': { version: '1.3.0' },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			parsed: { vulnerabilities: { leftpad: { range: '1.3.0', via: [{ source: 1, severity: 'high', url: 'https://example.com/advisory' }] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'npm:leftpad@1.3.0'), JSON.stringify(result.matches));
		assert.ok(result.queriedCoordinates.includes('npm:lodash@4.17.21'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.queriedCoordinates.some(c => c.startsWith('npm:leftpad@')), JSON.stringify(result.queriedCoordinates));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: a pip-audit dependency entry with a non-empty but entirely malformed 'vulns' array (e.g. [null]) is unresolved, never silently dropped from every bucket", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'flask', version: '2.0.0', vulns: [null] }] } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(!result.queriedCoordinates.some(c => c.includes('flask')), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.matches.some(m => m.coordinate.includes('flask')), JSON.stringify(result.matches));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('pip:flask@2.0.0')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: a pip-audit dependency entry with no 'vulns' key at all is unresolved, never reported as cleanly audited", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'flask==2.0.0\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'flask', version: '2.0.0' }] } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.ok(!result.queriedCoordinates.some(c => c.toLowerCase().includes('flask')), JSON.stringify(result.queriedCoordinates));
		assert.ok(result.unresolvedDependencies.some(d => d.toLowerCase().includes('flask')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: pkg_audit spawnError for a manager -> recorded in unavailableSources', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => spawnErrorResult('npm not found: ENOENT'));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.unavailableSources.some(s => s.includes('npm')), JSON.stringify(result.unavailableSources));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: every attempted manager's perManagerMode entry carries a configuredDestination", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		_setConfigGetForTests(async () => shellOk('https://registry.npmjs.org/\n'));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.perManagerMode.length > 0, 'expected at least one perManagerMode entry');
		for (const entry of result.perManagerMode) {
			assert.ok(entry.configuredDestination !== undefined, JSON.stringify(entry));
		}
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a vulnerable package name with TWO different locked instances only reports the affected node path, and the OTHER instance stays in queriedCoordinates as clean', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: {
				'': {},
				'node_modules/demo': { version: '1.0.0' },
				'node_modules/other/node_modules/demo': { version: '2.0.0' },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			parsed: { vulnerabilities: { demo: { range: '<2.0.0', nodes: ['node_modules/demo'], via: [{ source: 1, severity: 'high', url: 'https://example.com/advisory' }] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'npm:demo@1.0.0'), JSON.stringify(result.matches));
		assert.ok(!result.matches.some(m => m.coordinate === 'npm:demo@2.0.0'), JSON.stringify(result.matches));
		assert.ok(result.queriedCoordinates.includes('npm:demo@2.0.0'), JSON.stringify(result.queriedCoordinates));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: cargo -- two locked versions of the same crate, only one reported vulnerable by cargo-audit -- the match uses the REPORTED version, the other stays clean', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'Cargo.toml'), '[package]\nname = "x"\n');
		writeFileSync(join(repo, 'Cargo.lock'), [
			'[[package]]', 'name = "demo"', 'version = "1.0.0"', 'source = "registry+https://github.com/rust-lang/crates.io-index"', '',
			'[[package]]', 'name = "demo"', 'version = "2.0.0"', 'source = "sparse+https://index.crates.io/"', '',
		].join('\n'));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'cargo', exitCode: 0,
			parsed: { vulnerabilities: { list: [{ package: { name: 'demo', version: '1.0.0' }, advisory: { id: 'RUSTSEC-1', severity: 'high' } }] } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'Cargo.toml' }, { path: 'Cargo.lock' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'cargo:demo@1.0.0'), JSON.stringify(result.matches));
		assert.ok(!result.matches.some(m => m.coordinate === 'cargo:demo@2.0.0'), JSON.stringify(result.matches));
		assert.ok(result.queriedCoordinates.includes('cargo:demo@2.0.0'), JSON.stringify(result.queriedCoordinates));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a pip-audit response naming a package EXCLUDED from the generated poetry export (not in includedNames) is rejected, never accepted as a clean coordinate', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'poetry.lock'), `
[[package]]
name = "requests"
version = "2.25.1"

[[package]]
name = "privatelib"
version = "0.1.0"

[package.source]
type = "git"
url = "https://github.com/example/privatelib.git"
`);
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'poetry', exitCode: 0,
			parsed: { dependencies: [
				{ name: 'requests', version: '2.25.1', vulns: [] },
				{ name: 'privatelib', version: '0.1.0', vulns: [] },
			] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'poetry.lock' }] });
		assert.ok(result.queriedCoordinates.includes('poetry:requests@2.25.1'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.queriedCoordinates.some(c => c.includes('privatelib')), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.matches.some(m => m.coordinate.includes('privatelib')), JSON.stringify(result.matches));
		assert.ok(result.unavailableSources.some(s => s.includes('privatelib')), JSON.stringify(result.unavailableSources));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('privatelib')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm's configuredDestination is resolved by shelling out to the manager's OWN 'config get registry' -- never a hand-parsed .npmrc", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		const captured: string[][] = [];
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		_setConfigGetForTests(async (argv) => {
			captured.push([...argv]);
			return shellOk('https://registry.example.invalid/\n');
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		const npmEntry = result.perManagerMode.find(e => e.manager === 'npm');
		assert.ok(npmEntry?.configuredDestination?.includes('registry.example.invalid'), JSON.stringify(npmEntry));
		assert.ok(!npmEntry?.configuredDestination?.includes('registry.npmjs.org'), JSON.stringify(npmEntry));
		assert.deepEqual(captured[0], ['npm', 'config', 'get', 'registry']);
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm's configuredDestination is reported 'unknown' (never silently the public default) when 'config get registry' itself fails to run", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		_setConfigGetForTests(async () => ({ stdout: '', stderr: 'npm: command not found', code: null, spawnError: true, timedOut: false, stdoutTruncated: false }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		const npmEntry = result.perManagerMode.find(e => e.manager === 'npm');
		assert.ok(npmEntry?.configuredDestination?.includes('unknown'), JSON.stringify(npmEntry));
		assert.ok(!npmEntry?.configuredDestination?.includes('registry.npmjs.org'), JSON.stringify(npmEntry));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: a genuine manager ambiguity (two lockfiles of the same family in one directory) is recorded as a coverage gap, never silently dropped from the evidence', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		writeFileSync(join(repo, 'pnpm-lock.yaml'), '');
		_setPkgAuditExecuteForTests(async () => { throw new Error('pkg_audit must never run for an ambiguous directory'); });
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package-lock.json' }, { path: 'pnpm-lock.yaml' }] });
		assert.deepEqual(result.perManagerMode, []);
		assert.deepEqual(result.matches, []);
		assert.ok(result.unavailableSources.some(s => s.includes('npm') && s.includes('pnpm')), JSON.stringify(result.unavailableSources));
		assert.equal(result.contentStable, true);
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm -- two advisories under the SAME package name cover DISJOINT version ranges; each applies only to the installed instance its own range actually covers", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: {
				'': {},
				'node_modules/demo': { version: '1.0.0' },
				'node_modules/other/node_modules/demo': { version: '2.0.0' },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			parsed: { vulnerabilities: { demo: {
				range: '<3.0.0',
				nodes: ['node_modules/demo', 'node_modules/other/node_modules/demo'],
				via: [
					{ source: 1, severity: 'high', url: 'https://example.com/advisory-a', range: '<2.0.0' },
					{ source: 2, severity: 'moderate', url: 'https://example.com/advisory-b', range: '>=2.0.0 <3.0.0' },
				],
			} } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		// Exactly two findings, not four: advisory A only against 1.0.0, advisory B only against 2.0.0.
		assert.equal(result.matches.length, 2, JSON.stringify(result.matches));
		assert.ok(result.matches.some(m => m.coordinate === 'npm:demo@1.0.0' && m.advisoryId.includes('advisory-a')), JSON.stringify(result.matches));
		assert.ok(result.matches.some(m => m.coordinate === 'npm:demo@2.0.0' && m.advisoryId.includes('advisory-b')), JSON.stringify(result.matches));
		assert.ok(!result.matches.some(m => m.coordinate === 'npm:demo@1.0.0' && m.advisoryId.includes('advisory-b')), JSON.stringify(result.matches));
		assert.ok(!result.matches.some(m => m.coordinate === 'npm:demo@2.0.0' && m.advisoryId.includes('advisory-a')), JSON.stringify(result.matches));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm -- an advisory whose range (or the instance's own version) is not valid semver is reported as unresolved, never silently matched or silently clean", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: { '': {}, 'node_modules/demo': { version: 'not-a-semver-version' } },
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			parsed: { vulnerabilities: { demo: { range: '<2.0.0', nodes: ['node_modules/demo'], via: [{ source: 1, severity: 'high', url: 'https://example.com/advisory' }] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(!result.matches.some(m => m.coordinate.includes('demo')), JSON.stringify(result.matches));
		assert.ok(!result.queriedCoordinates.some(c => c.includes('demo')), JSON.stringify(result.queriedCoordinates));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('demo')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm -- a vulnerabilities entry with an entirely EMPTY 'via' array is unresolved, never silently dropped from every bucket (regression: it must not vanish from matches, queriedCoordinates AND unresolvedDependencies all at once)", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: { '': {}, 'node_modules/demo': { version: '1.0.0' } },
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			parsed: { vulnerabilities: { demo: { range: '<2.0.0', nodes: ['node_modules/demo'], via: [] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(!result.matches.some(m => m.coordinate.includes('demo')), JSON.stringify(result.matches));
		assert.ok(!result.queriedCoordinates.some(c => c.includes('demo')), JSON.stringify(result.queriedCoordinates));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('demo')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: a pip-audit response naming a package under a DIFFERENT but PEP-503-equivalent spelling (typing_extensions vs typing-extensions) is NOT rejected as unexpected", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'poetry.lock'), `
[[package]]
name = "typing_extensions"
version = "4.0.0"
`);
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'poetry', exitCode: 0,
			// pip-audit itself returns the PyPI-canonical spelling, which can
			// differ from how the lockfile spells the same package.
			parsed: { dependencies: [{ name: 'typing-extensions', version: '4.0.0', vulns: [] }] },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'poetry.lock' }] });
		assert.ok(result.queriedCoordinates.includes('poetry:typing-extensions@4.0.0'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.unavailableSources.some(s => s.includes('typing')), JSON.stringify(result.unavailableSources));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm v1 lockfile -- a nested dependency (a different version bundled under a parent) is still part of the clean inventory, not just the top-level one', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			dependencies: {
				parent: { version: '1.0.0', dependencies: { child: { version: '2.0.0' } } },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.queriedCoordinates.includes('npm:parent@1.0.0'), JSON.stringify(result.queriedCoordinates));
		assert.ok(result.queriedCoordinates.includes('npm:child@2.0.0'), JSON.stringify(result.queriedCoordinates));
	} finally {
		cleanup(repo);
	}
});

test("collectDependencyAdvisories: npm -- an instance whose version is outside every advisory OBJECT's range, but whose 'via' ALSO carries an unexplained transitive STRING entry, is unresolved, never silently clean", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			packages: {
				'': {},
				'node_modules/demo': { version: '1.0.0' },
				'node_modules/other/node_modules/demo': { version: '2.0.0' },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 0,
			// npm's own mixed shape: a direct advisory object (affecting only
			// 1.0.0) PLUS a bare string naming a transitive chain that carries
			// no range of its own at all -- 2.0.0 is listed in 'nodes' (so npm
			// itself considers it affected, via that chain) but no advisory
			// object's range covers it.
			parsed: { vulnerabilities: { demo: {
				range: '<3.0.0',
				nodes: ['node_modules/demo', 'node_modules/other/node_modules/demo'],
				via: [
					{ source: 1, severity: 'high', url: 'https://example.com/advisory-direct', range: '<2.0.0' },
					'child',
				],
			} } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.ok(result.matches.some(m => m.coordinate === 'npm:demo@1.0.0'), JSON.stringify(result.matches));
		assert.ok(!result.queriedCoordinates.includes('npm:demo@2.0.0'), JSON.stringify(result.queriedCoordinates));
		assert.ok(!result.matches.some(m => m.coordinate === 'npm:demo@2.0.0'), JSON.stringify(result.matches));
		assert.ok(result.unresolvedDependencies.some(d => d.includes('npm:demo@2.0.0')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});


/** The report's own supplemental markdown for `evidence`, with no code findings. */
function supplementalMarkdownFor(evidence: Awaited<ReturnType<typeof collectDependencyAdvisories>>): string {
	const receipt = { id: 'r', result: 'pass' as const, ranAt: '2026-12-01T00:00:00.000Z' };
	return assembleSecurityReport(evidence, [], [], { round1: receipt, round2: receipt }, { status: 'configured', provider: 'cli-claude', modelId: 'opus' }, { path: '', markdown: '' }).supplementalMarkdown;
}

for (const scenario of [
	{ name: 'npm manifest and lockfile outside the targets', files: { 'package.json': '{}\n', 'package-lock.json': '{}\n' }, expected: 'npm in .: not audited -- the review targets do not include package.json, package-lock.json' },
	{ name: 'npm manifest with no lockfile', files: { 'package.json': '{}\n' }, expected: 'npm in .: not audited -- the review targets do not include package.json' },
	{ name: 'pyproject with no requirements file', files: { 'pyproject.toml': '[project]\nname = "demo"\n' }, expected: 'pip in .: not audited -- the review targets do not include requirements.txt (not present)' },
	{ name: 'a manifest in a subdirectory', files: { 'service/package.json': '{}\n' }, expected: 'npm in service: not audited -- the review targets do not include service/package.json' },
]) {
	test(`collectDependencyAdvisories: a manager the targets do not cover is reported as unverified coverage, never clean -- ${scenario.name}`, async () => {
		const repo = initRepo();
		treatAsRegistered(repo);
		try {
			for (const [file, content] of Object.entries(scenario.files)) {
				mkdirSync(join(repo, file, '..'), { recursive: true });
				writeFileSync(join(repo, file), content);
			}
			let audits = 0;
			_setPkgAuditExecuteForTests(async () => { audits++; return spawnErrorResult('must not run'); });
			const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }] });
			assert.equal(audits, 0);
			assert.deepEqual(result.unavailableSources, [scenario.expected]);
			const markdown = supplementalMarkdownFor(result);
			assert.ok(markdown.includes(`- ${scenario.expected} (unavailable)`), markdown);
			assert.ok(!markdown.includes('## Unverified coverage\n\nNone.'), markdown);
		} finally {
			cleanup(repo);
		}
	});
}

test('collectDependencyAdvisories: the coverage note for a large closure names a few files and counts the rest', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const includes = Array.from({ length: 8 }, (_, i) => `f${i}.txt`);
		writeFileSync(join(repo, 'requirements.txt'), includes.map(f => `-r ${f}\n`).join(''));
		for (const file of includes) { writeFileSync(join(repo, file), 'six==1.0\n'); }
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'requirements.txt' }] });
		assert.equal(result.unavailableSources.length, 1, JSON.stringify(result.unavailableSources));
		// requirements.txt is targeted and read; the eight files it includes are not.
		assert.match(result.unavailableSources[0]!, /^pip in \.: not audited -- the review targets do not include .+ and 3 more$/);
	} finally {
		cleanup(repo);
	}
});

for (const scenario of [
	{
		name: 'the lockfile export fails', files: { 'service/Pipfile.lock': 'not json' },
		audit: spawnErrorResult('must not run'), expected: /^pipenv in service: not audited -- could not generate requirementsPath from its lockfile \(.+\)$/,
	},
	{
		name: 'the audit does not run', files: { 'service/package.json': '{}\n', 'service/package-lock.json': '{}\n' },
		audit: spawnErrorResult('npm not found'), expected: /^npm in service: npm not found$/,
	},
	{
		name: 'the audit output cannot be read', files: { 'service/package.json': '{}\n', 'service/package-lock.json': '{}\n' },
		audit: okResult({ manager: 'npm', exitCode: 1, parsed: { error: { code: 'ENOLOCK' } } }), expected: /^npm in service: unparseable audit output$/,
	},
]) {
	test(`collectDependencyAdvisories: an unaudited manager is named with its directory when ${scenario.name}`, async () => {
		const repo = initRepo();
		treatAsRegistered(repo);
		try {
			for (const [file, content] of Object.entries(scenario.files)) {
				mkdirSync(join(repo, file, '..'), { recursive: true });
				writeFileSync(join(repo, file), content);
			}
			_setPkgAuditExecuteForTests(async () => scenario.audit);
			const result = await collectDependencyAdvisories(repo, { entries: Object.keys(scenario.files).map(path => ({ path })) });
			assert.equal(result.unavailableSources.length, 1, JSON.stringify(result.unavailableSources));
			assert.match(result.unavailableSources[0]!, scenario.expected);
		} finally {
			cleanup(repo);
		}
	});
}

// --- nothing runs in the reviewed repository (ISSUE-4070496962fd438d) -----------

function put(repo: string, files: Record<string, string>): void {
	for (const [file, content] of Object.entries(files)) {
		mkdirSync(join(repo, file, '..'), { recursive: true });
		writeFileSync(join(repo, file), content);
	}
}

/** Counts every program the collector would start. */
function countLaunches(): { lookups: number; audits: number } {
	const count = { lookups: 0, audits: 0 };
	_setConfigGetForTests(async () => { count.lookups++; return shellOk('https://registry.npmjs.org/\n'); });
	_setPkgAuditExecuteForTests(async () => { count.audits++; return spawnErrorResult('must not run'); });
	return count;
}

const targetsOf = (paths: readonly string[]) => ({ entries: ['app.ts', ...paths].map(path => ({ path })) });

test('pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const covered = { 'web/package.json': '{}\n', 'web/pnpm-lock.yaml': '', 'ui/package.json': '{}\n', 'ui/yarn.lock': '', 'svc/go.mod': 'module demo\n' };
		const uncovered = { 'other/package.json': '{}\n', 'other/yarn.lock': '' };
		put(repo, { ...covered, ...uncovered });
		const count = countLaunches();

		const result = await collectDependencyAdvisories(repo, targetsOf(Object.keys(covered)));

		assert.deepEqual(count, { lookups: 0, audits: 0 });
		assert.deepEqual([...result.unavailableSources].sort(), [
			'go in svc: not audited -- govulncheck is not run: its audit output cannot be read',
			'pnpm in web: not audited -- pnpm is not run: it can execute code supplied by the repository, and its audit output cannot be read',
			'yarn in other: not audited -- yarn is not run: it can execute code supplied by the repository, and its audit output cannot be read',
			'yarn in ui: not audited -- yarn is not run: it can execute code supplied by the repository, and its audit output cannot be read',
		]);
		assert.deepEqual([...result.perManagerMode].map(e => JSON.stringify(e)).sort(), ['go', 'pnpm', 'yarn', 'yarn'].map(manager => JSON.stringify({ manager, mode: 'unsupported' })));
		assert.deepEqual([result.queriedCoordinates, result.matches], [[], []]);
		const markdown = supplementalMarkdownFor(result);
		for (const note of result.unavailableSources) { assert.ok(markdown.includes(`- ${note} (unavailable)`), markdown); }
	} finally {
		cleanup(repo);
	}
});

test('an uncovered npm manager starts no program and records no destination', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		put(repo, { 'package.json': '{}\n', 'package-lock.json': '{}\n' });
		const count = countLaunches();
		const result = await collectDependencyAdvisories(repo, targetsOf(['package.json']));
		assert.deepEqual(count, { lookups: 0, audits: 0 });
		assert.deepEqual(result.perManagerMode, [{ manager: 'npm', mode: 'unsupported' }]);
		assert.deepEqual(result.unavailableSources, ['npm in .: not audited -- the review targets do not include package-lock.json']);
	} finally {
		cleanup(repo);
	}
});

test('every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	const before = { PATH: process.env['PATH'], PYTHONPATH: process.env['PYTHONPATH'] };
	try {
		const files = {
			'package.json': '{"name":"app","scripts":{"x":"y"}}', 'package-lock.json': '{"lockfileVersion":3,"packages":{"":{}}}',
			'py/Pipfile.lock': JSON.stringify({ default: { requests: { version: '==2.25.1' } } }),
			'lib/requirements.txt': 'flask==2.0.0\n', 'rs/Cargo.lock': '', 'rs/Cargo.toml': '',
		};
		put(repo, files);
		mkdirSync(join(repo, 'node_modules', '.bin'), { recursive: true });
		// Stand-ins found outside the repository; their launch is replaced below.
		const tools = mkdtempSync(join(tmpdir(), 'insrc-collect-tools-'));
		for (const name of ['npm', 'pip-audit', 'cargo-audit']) { writeFileSync(join(tools, name), '#!/bin/sh\n'); chmodSync(join(tools, name), 0o755); }
		const searchPath = [tools, before.PATH].join(delimiter);
		process.env['PATH'] = [join(repo, 'node_modules', '.bin'), searchPath].join(delimiter);
		process.env['PYTHONPATH'] = repo;
		const saved = savedAnalysisExecution(repo);

		// Everything is recorded here and checked after the collection: an assertion
		// thrown inside a launch would be swallowed as that launch failing.
		interface Launch { argv: readonly string[]; cwd: string; env: NodeJS.ProcessEnv | undefined; files: string[]; outside: boolean }
		const launches: Launch[] = [];
		const lookupRepos: string[] = [];
		const record = (argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv | undefined): void => {
			launches.push({ argv, cwd, env, files: readdirSync(cwd).sort(), outside: relative(realpathSync(repo), realpathSync(cwd)).startsWith('..') });
		};
		_setConfigGetForTests(async (argv, cwd, env, reviewedRepo) => { record(argv, cwd, env); lookupRepos.push(reviewedRepo); return shellOk('https://registry.example/\n'); });
		// The real pkg_audit tool runs through the shared dispatcher; only its process launch is replaced.
		const dispatched: unknown[] = [];
		_setPkgAuditExecuteForTests((input, deps) => { dispatched.push(deps.connectionExecution); return executeTool(pkgAuditTool.id, input, deps); });
		_setPkgAuditShellForTests(async (command, options) => {
			// The tool starts the file it checked, by its full path.
			assert.equal(command[0], join(tools, basename(command[0]!)));
			const argv = [basename(command[0]!), ...command.slice(1)];
			record(argv, options!.cwd!, options!.env);
			// A failing and a throwing audit leave no folder behind either.
			if (argv[0] === 'cargo-audit') { throw new Error('boom'); }
			if (argv[0] === 'pip-audit') { return { stdout: '', stderr: 'ENOENT', code: null, spawnError: true, timedOut: false, stdoutTruncated: false }; }
			return shellOk(JSON.stringify({ vulnerabilities: {} }));
		});

		const result = await runInStepContext({ cwd: repo, connectionExecution: saved }, () => collectDependencyAdvisories(repo, targetsOf(Object.keys(files))));

		const summary = launches.map(l => `${l.argv.map(a => (a.startsWith(l.cwd) ? '<folder>' + a.slice(l.cwd.length) : a)).join(' ')} | ${l.files.join(',')}`);
		assert.deepEqual(summary.sort(), [
			'cargo-audit audit --json | Cargo.lock',
			'npm audit --json --package-lock-only --ignore-scripts --include=prod --include=dev --include=optional --include=peer --offline=false --audit=true --workspaces=null | package-lock.json,package.json',
			'npm config get registry | package-lock.json,package.json',
			'pip-audit -f json -r <folder>/requirements.txt --no-deps --disable-pip | requirements.txt',
			'pip-audit -f json -r <folder>/requirements.txt --no-deps --disable-pip | requirements.txt',
		]);
		for (const launch of launches) {
			const what = launch.argv.join(' ');
			assert.equal(launch.outside, true, `${what}: the folder is outside the repository`);
			// What is passed on is the real folder each entry was checked as.
			const real = searchPath.split(delimiter).map(entry => { try { return realpathSync(entry); } catch { return entry; } });
			// cargo-audit is started on the environment it was looked up on: cargo's home bin folder comes first.
			const cargoBin = launch.argv[0] === 'cargo-audit' ? [join(process.env['CARGO_HOME'] ?? join(process.env['HOME'] ?? '', '.cargo'), 'bin')] : [];
			assert.equal(launch.env?.['PATH'], [...cargoBin, ...real].join(delimiter), `${what}: the repository is off the search path`);
			assert.equal(launch.env?.['PYTHONSAFEPATH'], '1', what);
			assert.equal(launch.env !== undefined && 'PYTHONPATH' in launch.env, false, what);
			assert.equal(existsSync(launch.cwd), false, `${what}: the folder was removed`);
		}
		assert.equal(new Set(launches.map(l => l.cwd)).size, 4, 'each project has its own folder');
		assert.deepEqual(dispatched, [saved, saved, saved, saved]);
		assert.deepEqual(lookupRepos, [repo]);
		rmSync(tools, { recursive: true, force: true });
		assert.equal(result.perManagerMode.find(e => e.manager === 'npm')?.configuredDestination, 'https://registry.example/ (npm audit)');
		assert.deepEqual([...result.unavailableSources].map(n => n.replace(/(pip-audit not found).*$/, '$1')).sort(), [
			'cargo in rs: boom', 'pip in lib: pip-audit not found', 'pipenv in py: pip-audit not found',
		], JSON.stringify(result.unavailableSources));
		assert.equal(result.queriedCoordinates.some(c => /^(cargo|pip|pipenv):/.test(c)), false);
	} finally {
		_setPkgAuditShellForTests();
		for (const [name, value] of Object.entries(before)) {
			if (value === undefined) { delete process.env[name]; } else { process.env[name] = value; }
		}
		cleanup(repo);
	}
});

test('no pin and missing lockfile cases are reported as not audited', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const files = { 'py/requirements.txt': 'flask>=2.0\n./localpkg\n', 'member/package.json': '{}\n', 'rs/Cargo.toml': '' };
		put(repo, files);
		const count = countLaunches();
		const result = await collectDependencyAdvisories(repo, targetsOf(Object.keys(files)));
		assert.deepEqual(count, { lookups: 0, audits: 0 });
		assert.deepEqual([...result.unavailableSources].sort(), [
			'cargo in rs: not audited -- no Cargo.lock in this directory',
			'npm in member: not audited -- no package-lock.json in this directory',
			'pip in py: not audited -- no exact pin to audit',
		]);
		assert.ok(result.unresolvedDependencies.some(n => n.startsWith('pip in py: flask: version-uncertain')), JSON.stringify(result.unresolvedDependencies));
		assert.ok(result.unresolvedDependencies.some(n => /^pip in py: .*an address or local path/.test(n)));
		assert.ok(result.unresolvedDependencies.some(n => /^pip in py: .*transitive dependencies were not resolved/.test(n)));
		assert.deepEqual([result.queriedCoordinates, result.matches], [[], []]);
		assert.ok(result.perManagerMode.every(e => e.mode === 'unsupported' && e.configuredDestination === undefined));
	} finally {
		cleanup(repo);
	}
});

// --- what was not checked is never clean (code review of Story s1) ---

test('collectDependencyAdvisories: npm -- a local, linked, git or off-registry package is never clean; an alias is accounted for under the package it installs', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const registry = (name: string, version: string): string => `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`;
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: {
				'': { name: 'root', version: '1.0.0' },
				'node_modules/plain': { version: '1.0.0', resolved: registry('plain', '1.0.0') },
				'node_modules/@s/scoped': { version: '2.0.0', resolved: registry('@s/scoped', '2.0.0'), dev: true },
				'node_modules/unsourced': { version: '3.0.0' },
				'node_modules/alias': { name: 'real', version: '4.0.0', resolved: registry('real', '4.0.0') },
				'node_modules/fromgit': { version: '5.0.0', resolved: 'git+ssh://git@github.com/o/fromgit.git#0123456' },
				'node_modules/tarball': { version: '6.0.0', resolved: 'https://example.com/tarball.tgz' },
				// The right path on a host that is not a registry the audit asks.
				'node_modules/elsewhere': { version: '10.0.0', resolved: 'https://unrelated.example/elsewhere/-/elsewhere-10.0.0.tgz' },
				'node_modules/swapped': { version: '7.0.0', resolved: registry('other', '7.0.0') },
				'packages/member': { name: 'member', version: '8.0.0' },
				'node_modules/member': { resolved: 'packages/member', link: true },
				'node_modules/dangling': { resolved: 'packages/dangling', link: true },
				'node_modules/versionless': {},
				// The audit reports this one, outside the affected range: still not clean.
				'node_modules/flagged': { version: '9.0.0', resolved: 'https://example.com/flagged.tgz' },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 1,
			parsed: { vulnerabilities: { flagged: { range: '<1.0.0', severity: 'high', via: [{ url: 'GHSA-1', range: '<1.0.0' }], nodes: ['node_modules/flagged'] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates].sort(), ['npm:@s/scoped@2.0.0', 'npm:plain@1.0.0', 'npm:real@4.0.0', 'npm:unsourced@3.0.0']);
		const local = 'not verified -- it is a local package of the project';
		const offRegistry = 'not verified -- it does not come from the registry the audit asked';
		assert.deepEqual([...result.unresolvedDependencies].sort(), [
			`npm:dangling: ${local}`,
			`npm:elsewhere@10.0.0: ${offRegistry}`,
			`npm:flagged@9.0.0: ${offRegistry}`,
			`npm:fromgit@5.0.0: ${offRegistry}`,
			`npm:member@8.0.0: ${local}`,
			`npm:swapped@7.0.0: ${offRegistry}`,
			`npm:tarball@6.0.0: ${offRegistry}`,
			'npm:versionless: not verified -- the lockfile gives no version',
		].map(note => `npm in .: ${note}`).concat('npm:flagged@9.0.0: pkg_audit did not report a definite result for this dependency'));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- with the audit registry unknown, an entry that names no source is not clean either', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: {
				'': { name: 'root', version: '1.0.0' },
				'node_modules/nosource': { version: '1.0.0' },
				'node_modules/withsource': { version: '2.0.0', resolved: 'https://registry.npmjs.org/withsource/-/withsource-2.0.0.tgz' },
			},
		}));
		_setConfigGetForTests(async () => ({ stdout: '', stderr: 'no', code: 1, spawnError: false, timedOut: false, stdoutTruncated: false }));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates], []);
		for (const name of ['nosource@1.0.0', 'withsource@2.0.0']) {
			assert.ok(result.unresolvedDependencies.some(n => n.includes(`npm:${name}`)), `${name}: ${JSON.stringify(result.unresolvedDependencies)}`);
		}
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a version match against an instance from another source is a lead, not a finding; a verified copy of the same version still is one', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: {
				'': { name: 'root', version: '1.0.0' },
				'node_modules/fromgit': { version: '1.0.0', resolved: 'git+ssh://git@github.com/o/fromgit.git#0123456' },
				'node_modules/shared': { version: '1.0.0', resolved: 'https://registry.example/shared/-/shared-1.0.0.tgz' },
				'node_modules/other/node_modules/shared': { version: '1.0.0', resolved: 'https://elsewhere.example/shared/-/shared-1.0.0.tgz' },
				'node_modules/only-elsewhere': { version: '1.0.0', resolved: 'https://elsewhere.example/only-elsewhere/-/only-elsewhere-1.0.0.tgz' },
			},
		}));
		_setConfigGetForTests(async () => shellOk('https://registry.example/\n'));
		const advisory = (name: string, nodes: string[]) => ({ range: '<2.0.0', severity: 'high', via: [{ url: `GHSA-${name}`, range: '<2.0.0' }], nodes });
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 1,
			parsed: { vulnerabilities: {
				fromgit: advisory('fromgit', ['node_modules/fromgit']),
				'only-elsewhere': advisory('only-elsewhere', ['node_modules/only-elsewhere']),
				// Both copies are named; only one of them comes from the registry the audit asked.
				shared: advisory('shared', ['node_modules/shared', 'node_modules/other/node_modules/shared']),
			} },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual(result.matches.map(m => m.coordinate), ['npm:shared@1.0.0']);
		assert.deepEqual([...result.queriedCoordinates], []);
		for (const name of ['fromgit@1.0.0', 'only-elsewhere@1.0.0']) {
			assert.ok(result.unresolvedDependencies.some(n => n.includes(`npm:${name}`)), `${name}: ${JSON.stringify(result.unresolvedDependencies)}`);
		}
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a scoped package that names no source is not clean, whoever sets its scope\'s registry; an unscoped one still is', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		// No scope mapping in the project: npm's user or global settings may still send a scope elsewhere.
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: {
				'': { name: 'root', version: '1.0.0' },
				'node_modules/@corp/pkg': { version: '1.0.0' },
				'node_modules/@sourced/pkg': { version: '2.0.0', resolved: 'https://registry.npmjs.org/@sourced/pkg/-/pkg-2.0.0.tgz' },
				'node_modules/plain': { version: '3.0.0' },
			},
		}));
		_setConfigGetForTests(async () => shellOk('https://registry.npmjs.org/\n'));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates].sort(), ['npm:@sourced/pkg@2.0.0', 'npm:plain@3.0.0']);
		assert.ok(result.unresolvedDependencies.some(n => n.includes('npm:@corp/pkg@1.0.0')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a package with no known installed version is a lead, never a confirmed finding, even when the audit range is one exact version', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': { name: 'root', version: '1.0.0' }, 'node_modules/demo': {} } }));
		_setConfigGetForTests(async () => ({ stdout: '', stderr: 'no', code: 1, spawnError: false, timedOut: false, stdoutTruncated: false }));
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 1,
			parsed: { vulnerabilities: { demo: { range: '1.0.0', severity: 'high', via: [{ url: 'GHSA-1', range: '<2.0.0' }], nodes: ['node_modules/demo'] } } },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.matches], []);
		assert.deepEqual([...result.queriedCoordinates], []);
		assert.ok(result.unresolvedDependencies.some(n => n.includes('npm:demo')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a package the audit reports but the lockfile gives no version is never inferred clean from the audit range', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: { '': { name: 'root', version: '1.0.0' }, 'node_modules/demo': {}, 'node_modules/absent-from-lock': undefined },
		}));
		// The audit's own range for the package is outside the advisory's range: were it taken for an installed version it would read as clean.
		_setPkgAuditExecuteForTests(async () => okResult({
			manager: 'npm', exitCode: 1,
			parsed: { vulnerabilities: {
				demo: { range: '2.0.0', severity: 'high', via: [{ url: 'GHSA-1', range: '<2.0.0' }], nodes: ['node_modules/demo'] },
				ghost: { range: '3.0.0', severity: 'high', via: [{ url: 'GHSA-2', range: '<3.0.0' }], nodes: ['node_modules/ghost'] },
			} },
		}));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates], []);
		assert.deepEqual([...result.matches], []);
		assert.ok(result.unresolvedDependencies.some(note => note.includes('npm:demo')), JSON.stringify(result.unresolvedDependencies));
		assert.ok(result.unresolvedDependencies.some(note => note.includes('npm:ghost')), JSON.stringify(result.unresolvedDependencies));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- the older lockfile shape: an alias keeps the installed name, a git or file version is not clean', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 1,
			dependencies: {
				alias: { version: 'npm:real@1.0.0' },
				fromgit: { version: 'git+https://github.com/o/fromgit.git#0123456' },
				local: { version: 'file:vendor/local', dependencies: { inner: { version: '2.0.0' } } },
			},
		}));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates].sort(), ['npm:inner@2.0.0', 'npm:real@1.0.0']);
		assert.deepEqual([...result.unresolvedDependencies].sort(), ['fromgit', 'local'].map(name => `npm in .: npm:${name}: not verified -- it does not come from the registry the audit asked`));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: cargo -- a local, git or other-registry crate is never clean, and a later table does not rename a package', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const block = (name: string, source?: string): string[] => ['[[package]]', `name = "${name}"`, 'version = "1.0.0"', ...(source !== undefined ? [`source = "${source}"`] : []), ''];
		writeFileSync(join(repo, 'Cargo.toml'), '[package]\nname = "x"\n');
		writeFileSync(join(repo, 'Cargo.lock'), [
			...block('local'),
			...block('fromgit', 'git+https://github.com/o/fromgit#0123456'),
			...block('private', 'registry+https://crates.example/index'),
			...block('plain', 'registry+https://github.com/rust-lang/crates.io-index'),
			'[[patch.unused]]', 'name = "unused"', 'version = "9.0.0"', '',
		].join('\n'));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'cargo', exitCode: 0, parsed: { vulnerabilities: { list: [] } } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'Cargo.toml' }, { path: 'Cargo.lock' }] });
		assert.deepEqual(result.queriedCoordinates, ['cargo:plain@1.0.0']);
		assert.deepEqual([...result.unresolvedDependencies].sort(), [
			'cargo:fromgit@1.0.0: not verified -- it does not come from crates.io',
			'cargo:local@1.0.0: not verified -- it is a local crate of the project',
			'cargo:private@1.0.0: not verified -- it does not come from crates.io',
		].map(note => `cargo in .: ${note}`));
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: the inventory is read from the audited copy, not from the project lockfile', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		const lock = (version: string): string => JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/demo': { version } } });
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), lock('1.0.0'));
		// The project file changes while the audit runs.
		_setPkgAuditExecuteForTests(async () => {
			writeFileSync(join(repo, 'package-lock.json'), lock('2.0.0'));
			return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } });
		});
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual(result.queriedCoordinates, ['npm:demo@1.0.0']);
		assert.equal(result.contentStable, false);
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- the project .npmrc need not be a review target; its registry lines are part of the content identity and nothing else of it is', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), '{}\n');
		let audits = 0;
		_setPkgAuditExecuteForTests(async () => { audits++; return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }); });
		const targets = { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] };
		const identityWith = async (npmrc: string | undefined): Promise<string> => {
			if (npmrc === undefined) { rmSync(join(repo, '.npmrc'), { force: true }); } else { writeFileSync(join(repo, '.npmrc'), npmrc); }
			return (await collectDependencyAdvisories(repo, targets)).contentIdentity;
		};
		const none = await identityWith(undefined);
		const one = await identityWith('registry=https://one.example/\n');
		assert.equal(audits, 2, 'the file is not required among the targets');
		assert.notEqual(one, none);
		assert.notEqual(await identityWith('registry=https://two.example/\n'), one);
		assert.notEqual(await identityWith('registry=https://one.example/\n@a:registry=https://one.example/\n'), one);
		// A setting that only has 'registry' in its name is not one the audit carries over.
		assert.equal(await identityWith('registry=https://one.example/\nomit-lockfile-registry-resolved=true\n'), one);
		// A quoted name that decodes to another setting is any other line. A quoted registry name, however spelled,
		// is a registry line: its own text binds. A section header or a name that cannot be read is one outcome.
		assert.equal(await identityWith('registry=https://one.example/\n"save-exact"=true\n'), one);
		assert.equal(await identityWith("registry=https://one.example/\n'save-exact'=false\n"), one);
		const quotedTwo = await identityWith('registry=https://one.example/\n"registry"=https://two.example/\n');
		assert.notEqual(quotedTwo, one);
		assert.notEqual(await identityWith('registry=https://one.example/\n"registry"=https://three.example/\n'), quotedTwo);
		assert.notEqual(await identityWith('registry=https://one.example/\n"\\u0072egistry"=https://two.example/\n'), quotedTwo);
		assert.notEqual(await identityWith("registry=https://one.example/\n'@a:registry'=https://four.example/\n"), one);
		const refused = await identityWith('registry=https://one.example/\n[section]\n');
		assert.notEqual(refused, one);
		assert.equal(await identityWith('registry=https://one.example/\n"unterminated=true\n[other]\n'), refused);
		// A change that cannot alter the registry leaves the identity as it was.
		assert.equal(await identityWith('registry=https://one.example/\n//registry.example/:_authToken=literal\nsave-exact=true\n; note\n'), one);
		assert.equal(await identityWith('registry=https://one.example/\n//registry.example/:_authToken=another\nsave-exact=false\n'), one);
		assert.equal(await identityWith('//registry.example/:_authToken=literal\n'), none);
		// A registry line changing while the audit runs is a change of content.
		writeFileSync(join(repo, '.npmrc'), 'registry=https://one.example/\n');
		_setPkgAuditExecuteForTests(async () => {
			writeFileSync(join(repo, '.npmrc'), 'registry=https://two.example/\n');
			return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } });
		});
		assert.equal((await collectDependencyAdvisories(repo, targets)).contentStable, false);
	} finally {
		cleanup(repo);
	}
});

test('collectDependencyAdvisories: npm -- a tarball from the registry the audit asks is verified, one from another host is not, and the public registries count only when the audit asks one of them', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'package.json'), '{}\n');
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: {
				'node_modules/mine': { version: '1.0.0', resolved: 'https://registry.example/npm/mine/-/mine-1.0.0.tgz' },
				'node_modules/public': { version: '2.0.0', resolved: 'https://registry.npmjs.org/public/-/public-2.0.0.tgz' },
				'node_modules/other': { version: '3.0.0', resolved: 'https://registry.other.example/other/-/other-3.0.0.tgz' },
				// The registry's host, but not the registry's address: another path of the same host.
				'node_modules/sibling': { version: '4.0.0', resolved: 'https://registry.example/other/sibling/-/sibling-4.0.0.tgz' },
				'node_modules/climbs': { version: '5.0.0', resolved: 'https://registry.example/npm/../other/climbs/-/climbs-5.0.0.tgz' },
			},
		}));
		_setConfigGetForTests(async () => shellOk('https://registry.example/npm/\n'));
		_setPkgAuditExecuteForTests(async () => okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: {} } }));
		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...result.queriedCoordinates].sort(), ['npm:mine@1.0.0']);
		// A private registry saying "nothing found" is no evidence about a release taken from the public registry.
		assert.deepEqual([...result.unresolvedDependencies].sort(), ['climbs@5.0.0', 'other@3.0.0', 'public@2.0.0', 'sibling@4.0.0'].map(c => `npm in .: npm:${c}: not verified -- it does not come from the registry the audit asked`));
		// Asking the public registry itself vouches for the public registries' releases (and for none of the private one's).
		for (const asked of ['https://registry.npmjs.org/\n', 'https://registry.yarnpkg.com/\n']) {
			_setConfigGetForTests(async () => shellOk(asked));
			const publicRun = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
			assert.deepEqual([...publicRun.queriedCoordinates].sort(), ['npm:public@2.0.0'], asked);
			assert.ok(publicRun.unresolvedDependencies.some(n => n.includes('npm:mine@1.0.0')), asked);
		}
		// With no registry resolved nothing is vouched for.
		_setConfigGetForTests(async () => ({ stdout: '', stderr: 'no', code: 1, spawnError: false, timedOut: false, stdoutTruncated: false }));
		const unknown = await collectDependencyAdvisories(repo, { entries: [{ path: 'app.ts' }, { path: 'package.json' }, { path: 'package-lock.json' }] });
		assert.deepEqual([...unknown.queriedCoordinates], []);
	} finally {
		cleanup(repo);
	}
});
