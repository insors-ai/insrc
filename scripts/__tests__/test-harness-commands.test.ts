import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { createRun, participantContext } from '../test-harness/context.mjs';
import { buildStages, fingerprint, npmEntrypoint, requirePreparedBuild, ROOT } from '../test-harness/build.mjs';
import { withRun } from '../test-harness/process.mjs';
import { parseArgs } from '../test-harness/run.mjs';
import { withSpecializedOwnership } from '../test-harness/specialized.mjs';

test('Root and VSCode command overlap refuses before asset synchronization', { timeout: 20000 }, async () => {
	const run = participantContext(ROOT); requirePreparedBuild(ROOT);
	assert.throws(() => createRun(ROOT), { code: 'harness-busy' });
		const before = fingerprint(ROOT, ['out', 'vscode-plugin/assets', 'src/assets/connection-management-gates.json']);
		const npm = npmEntrypoint(process.env);
		for (const args of [[npm, 'run', 'build'], [npm, 'test', '--', 'scripts/__tests__/test-harness.test.ts'], [npm, '--prefix', 'vscode-plugin', 'test'], ['scripts/connection-management-regression.mjs'], ['scripts/connection-test-regression.mjs']]) {
			const child = spawnSync(run.runtime.executable, args, { cwd: ROOT, env: { ...process.env, INSRC_TEST_RUN_ID: '', INSRC_TEST_ROOT: '' }, encoding: 'utf8', timeout: 5000 });
			assert.notEqual(child.status, 0, args.join(' '));
			assert.match(child.stdout + child.stderr, /harness-busy|Checkout already owned/, args.join(' '));
		}
		assert.equal(fingerprint(ROOT, ['out', 'vscode-plugin/assets', 'src/assets/connection-management-gates.json']), before);
});

function reportProperty(file: string, name: string): ts.Expression {
	const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
	let result: ts.Expression | undefined;
	function visit(node: ts.Node) {
		if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'report' && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
			const property = node.initializer.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText(source) === name);
			if (property && ts.isPropertyAssignment(property)) result = property.initializer;
		}
		ts.forEachChild(node, visit);
	}
	visit(source); assert.ok(result, `${file}: report.${name} exists`); return result;
}

test('Build stages and specialized launcher gate policies survive wrapper integration', () => {
	const stages = buildStages({ environment: () => process.env });
	assert.deepEqual(stages.map(args => args[0].endsWith('npm-cli.js') ? args.slice(1).join(' ') : args.join(' ')), [
		'scripts/clean-output.mjs', 'run build --workspace @insrc/project-memory', 'node_modules/typescript/bin/tsc --inlineSources', 'run typecheck:tools', 'scripts/forbidden-spawn-scan.mjs --fail', 'build-process-broker.mjs', 'build-shutdown-watchdog.mjs', 'scripts/check-model-definitions.mjs', 'copy-assets.mjs',
	]);
	const expression = reportProperty('scripts/connection-management-regression.mjs', 'ready');
	const ready = new Function('build', 'sweep', 'sourceDrift', 'compiledDrift', `return (${expression.getText()});`);
	for (const build of [0, 1]) for (const sweep of [0, 1]) for (const source of [false, true]) for (const compiled of [false, true]) assert.equal(ready({ code: build }, { code: sweep }, source ? ['changed'] : [], compiled ? ['changed'] : []), build === 0 && sweep === 0 && !source && !compiled);
	assert.equal(reportProperty('scripts/connection-test-regression.mjs', 'releaseReady').kind, ts.SyntaxKind.FalseKeyword);
	const plugin = JSON.parse(readFileSync(join(ROOT, 'vscode-plugin/package.json'), 'utf8'));
	assert.equal(plugin.scripts.pretest, undefined);
	assert.equal(plugin.scripts.test, 'node ../scripts/test-harness/run.mjs --suite=vscode');
	assert.equal(plugin.scripts['sync-assets'], 'node ../scripts/sync-client-runtime-assets.mjs vscode');
	const sync = readFileSync(join(ROOT, 'scripts/sync-client-runtime-assets.mjs'), 'utf8');
	assert.match(sync, /process\.env\.INSRC_PACKAGED_INSTALLER/);
	assert.match(sync, /assertPackagedSourceBootstrap\(source\)/);
	assert.deepEqual(parseArgs(ROOT, ['--suite=vscode', 'src/chat/__tests__/docs-review-panel.test.ts']).files, ['vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts']);
});

test('Specialized stages retain writer ownership and reader closure precedes later mutation', async t => {
	const root = mkdtempSync(join(tmpdir(), 'insrc-specialized-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	mkdirSync(join(root, 'src/__tests__'), { recursive: true }); writeFileSync(join(root, 'src/__tests__/fixture.test.ts'), '');
	await withSpecializedOwnership(root, async execute => {
		assert.throws(() => createRun(root), { code: 'harness-busy' });
		const result = await execute(['-e', "const f=require('node:fs');if(!f.existsSync('.insrc/tmp/test-harness/active/writer')||process.env.INSRC_LIVE_TESTS!=='0')process.exit(9);process.stdout.write('writer held')"], join(root, 'stage.log'));
		assert.equal(result.code, 0);
		assert.equal(readFileSync(join(root, 'stage.log'), 'utf8'), 'writer held');
	});
	assert.equal(existsSync(join(root, '.insrc/tmp/test-harness/active')), false);
	const run = createRun(root);
	await withRun(run, async scope => {
		run.transition('reading');
		const pending = scope.start(run.runtime.executable, ['-e', 'setTimeout(()=>{},150)']);
		assert.throws(() => run.transition('mutating'), { code: 'harness-busy' });
		assert.equal((await pending).code, 0);
		run.transition('mutating');
	});
});

test('Native refusal and saved-mode controls remain enforced', { timeout: 120000 }, async () => {
	requirePreparedBuild(ROOT);
	const selection = parseArgs(ROOT, ['--concurrency=1', '--test-name-pattern=spawn, readiness, malformed identity and native permission failures|owner context is immutable lazy quiet', 'src/shared/__tests__/daemon-process-client.test.ts', 'src/daemon/db/__tests__/driver-log-policy.test.ts']);
	// These are prepared readers under this coordinator, never a second writer
	// trying to build the checkout owned by our parent. Each owned direct child
	// joins before the next starts, and inherits the verified prepared context.
	const childEnv = { ...process.env }; delete childEnv['NODE_TEST_CONTEXT'];
	for (const file of selection.files) {
		const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', '--test-reporter=tap', ...selection.testFlags, file], { cwd: ROOT, env: childEnv, encoding: 'utf8', timeout: 100000 });
		assert.equal(result.status, 0, result.stdout + result.stderr); assert.equal(result.error, undefined); assert.equal(result.signal, null);
		for (const [name, count] of [['tests', 1], ['pass', 1], ['fail', 0], ['skipped', 0], ['cancelled', 0]]) assert.match(result.stdout, new RegExp('^# ' + name + ' ' + count + '$', 'm'));
	}
});
