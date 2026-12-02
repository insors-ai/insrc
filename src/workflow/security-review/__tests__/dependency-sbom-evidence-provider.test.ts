/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t7: createDependencySbomEvidenceProvider.
 * Run: npx tsx --test src/workflow/security-review/__tests__/dependency-sbom-evidence-provider.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

import { registerGitTools } from '../../../daemon/tools/builtins/git/index.js';
import { createDependencySbomEvidenceProvider } from '../dependency-sbom-evidence-provider.js';
import { _setPkgAuditExecuteForTests, _setConfigGetForTests } from '../collect-dependency-advisories.js';
import { _setContentIdentityDepsForTests } from '../content-identity.js';
import type { ToolInput, ToolResult } from '../../../daemon/tools/types.js';
import type { ShellResult } from '../../../daemon/tools/shell-helper.js';

// computeContentIdentity (called by collectDependencyAdvisories) resolves HEAD
// through the shared executeTool dispatcher (git_rev_parse), not a raw git
// subprocess -- the tool must be registered before any test in this file runs.
registerGitTools();

function initRepo(): string {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-sbom-provider-'));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
	execFileSync('git', ['config', 'user.name', 'test'], { cwd: repo });
	writeFileSync(join(repo, 'package.json'), '{}\n');
	writeFileSync(join(repo, 'package-lock.json'), '{}\n');
	execFileSync('git', ['add', '.'], { cwd: repo });
	execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: repo });
	return repo;
}

function treatAsRegistered(repoPath: string): void {
	_setContentIdentityDepsForTests(async candidate => candidate === repoPath);
}

function okResult(data: { manager: string; exitCode: number | null; parsed: unknown }): ToolResult {
	return { output: 'ok', format: 'text', success: true, data: { stdout: '', stderr: '', ...data } };
}

async function defaultConfigGetStub(): Promise<ShellResult> {
	return { stdout: 'https://registry.npmjs.org/\n', stderr: '', code: 0, spawnError: false, timedOut: false, stdoutTruncated: false };
}
_setConfigGetForTests(defaultConfigGetStub);

function cleanup(repo: string): void {
	_setPkgAuditExecuteForTests();
	_setConfigGetForTests(defaultConfigGetStub);
	_setContentIdentityDepsForTests();
	rmSync(repo, { recursive: true, force: true });
}

test('createDependencySbomEvidenceProvider: run() rejects rather than emitting evidence when the collection is contentStable:false', async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		writeFileSync(join(repo, 'requirements.txt'), 'demo==1.0.0\n');
		execFileSync('git', ['add', '.'], { cwd: repo });
		execFileSync('git', ['commit', '-q', '-m', 'add requirements.txt'], { cwd: repo });
		_setPkgAuditExecuteForTests(async () => {
			// Simulate the target changing mid-audit (the collector's own
			// post-collection hash re-check is what actually catches this --
			// the audit result itself is unaffected).
			writeFileSync(join(repo, 'requirements.txt'), 'demo==2.0.0\n');
			return okResult({ manager: 'pip', exitCode: 0, parsed: { dependencies: [{ name: 'demo', version: '1.0.0', vulns: [{ id: 'PYSEC-1' }] }] } });
		});
		const provider = createDependencySbomEvidenceProvider(repo);
		await assert.rejects(
			() => provider.run({ category: 'dependency-sbom', targets: { entries: [{ path: 'requirements.txt' }] } }),
			/contentStable:false/,
		);
	} finally {
		writeFileSync(join(repo, 'requirements.txt'), 'demo==1.0.0\n');
		cleanup(repo);
	}
});

test("createDependencySbomEvidenceProvider: category is 'dependency-sbom' and run() delegates to collectDependencyAdvisories with the captured repoPath", async () => {
	const repo = initRepo();
	treatAsRegistered(repo);
	try {
		// The audit's report is a finding only for a package the lockfile says is installed.
		writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({
			lockfileVersion: 3,
			packages: { '': { name: 'root', version: '1.0.0' }, 'node_modules/flask': { version: '2.0.0', resolved: 'https://registry.npmjs.org/flask/-/flask-2.0.0.tgz' } },
		}));
		execFileSync('git', ['add', '.'], { cwd: repo });
		execFileSync('git', ['commit', '-q', '-m', 'lock flask'], { cwd: repo });
		_setPkgAuditExecuteForTests(async (input: ToolInput) => {
			assert.equal(input['manager'], 'npm');
			return okResult({ manager: 'npm', exitCode: 0, parsed: { vulnerabilities: { flask: { range: '2.0.0', nodes: ['node_modules/flask'], via: [{ source: 1, severity: 'high', url: 'https://example.com/advisory' }] } } } });
		});
		const provider = createDependencySbomEvidenceProvider(repo);
		assert.equal(provider.category, 'dependency-sbom');

		const targets = { entries: [{ path: 'package.json' }, { path: 'package-lock.json' }] };
		const output = await provider.run({ category: 'dependency-sbom', targets });

		assert.equal(output.evidence.length, 1);
		assert.equal(output.evidence[0]?.providerCategory, 'dependency-sbom');
	} finally {
		cleanup(repo);
	}
});
