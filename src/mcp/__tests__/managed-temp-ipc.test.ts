import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { RPC_AUDIT } from '../../daemon/repo-call-audit.js';
import { methodClasses } from '../../daemon/threads/method-class.js';
import { readProcessIdentity } from '../../shared/daemon-process.js';
import { currentManagedTempOwner, MANAGED_TEMP_LAUNCH_MODE, ManagedTempOwnership } from '../../shared/managed-temp-ownership.js';
import type { LaunchReservation, TempEvidenceHold, TempLease } from '../../shared/managed-temp-ownership.js';
import { body, rpc, startDaemon, startMcp } from './helpers/mcp-e2e.js';

const execute = promisify(execFile);

test('managed temp MCP and Unix IPC verify repository and kernel-owned lease scope', { timeout: 100_000 }, async t => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-managed-ipc-')));
	const home = join(root, 'home'), base = join(root, 'base'), state = join(root, 'authority');
	const checkout = join(root, 'checkout'), other = join(root, 'other'), foreign = join(root, 'foreign');
	const binary = join(root, 'native');
	const daemons: Awaited<ReturnType<typeof startDaemon>>[] = [];
	const clients: Awaited<ReturnType<typeof startMcp>>[] = [];
	t.after(async () => {
		try {
			for (const mcp of clients.reverse()) await mcp.close();
		} finally {
			try { for (const daemon of daemons.reverse()) await daemon.stop(); }
			finally { await rm(root, { recursive: true, force: true }); }
		}
	});
	for (const directory of [home, base, checkout, other, foreign]) await mkdir(directory, { mode: 0o700 });
	await execute(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
		fileURLToPath(new URL('../../native/source-actor/main.c', import.meta.url)), '-o', binary]);
	const daemon = await startDaemon(home, { env: {
		TMPDIR: base, TMP: base, TEMP: base, INSRC_MANAGED_TEMP_STATE: state,
		INSRC_TEST_HOOKS: '1', INSRC_TEST_MANAGED_TEMP_SUPERVISOR: binary,
	} });
	daemons.push(daemon);
	await rpc(daemon.sock, 'repo.add', { path: checkout });
	await rpc(daemon.sock, 'repo.add', { path: other });
	const supervisorEnv = { INSRC_TEST_HOOKS: '1', INSRC_TEST_MANAGED_TEMP_SUPERVISOR: binary };
	let approved = false;
	const approvalMessages: string[] = [];
	const mcp = await startMcp(home, checkout, 'claude-code', supervisorEnv, request => {
		assert.equal(request.params.mode, 'form');
		approvalMessages.push(request.params.message);
		return approved ? { action: 'accept', content: { approve: true } } : { action: 'decline' };
	});
	clients.push(mcp);
	const call = (name: string, args: Record<string, unknown> = {}) => mcp.client.callTool({
		name: `insrc_temp_${name}`, arguments: { fullProjectPath: checkout, ...args },
	});
	const names = (await mcp.client.listTools()).tools.map(tool => tool.name);
	for (const name of ['allocate', 'renew', 'release', 'prepare_launch', 'run_launch', 'pin', 'retire_pin', 'resolve', 'readiness']) {
		assert.ok(names.includes(`insrc_temp_${name}`));
	}
	assert.equal(names.includes('insrc_temp_bind_borrower'), false);
	for (const method of ['temp.openLaunch', 'temp.armBorrower', 'temp.confirmLaunch']) {
		assert.equal(methodClasses.classOf(method), 'session');
		assert.equal(RPC_AUDIT[method]?.kind, 'daemon-store');
	}
	assert.deepEqual(body(await call('readiness')), { status: 'ready' });
	assert.deepEqual(body(await call('readiness', { fullProjectPath: foreign })), { status: 'scope-denied' });
	assert.deepEqual(body(await call('readiness', { operation: 'launch' })), { status: 'ready' });
	assert.deepEqual(body(await call('readiness', { operation: 'launch', fullProjectPath: foreign })), { status: 'scope-denied' });
	for (const executable of [join(root, 'missing-supervisor'), '/bin/true']) {
		const client = await startMcp(home, checkout, 'unsupported-supervisor', {
			...supervisorEnv, INSRC_TEST_MANAGED_TEMP_SUPERVISOR: executable,
		}, () => assert.fail('readiness must never request command approval'));
		clients.push(client);
		const readiness = (operation: string) => client.client.callTool({
			name: 'insrc_temp_readiness', arguments: { fullProjectPath: checkout, operation },
		});
		assert.deepEqual(body(await readiness('allocate')), { status: 'ready' });
		assert.deepEqual(body(await readiness('launch')), { status: 'unsupported' });
	}
	await assert.rejects(stat(state), { code: 'ENOENT' });
	await assert.rejects(stat(join(base, '.insrc')), { code: 'ENOENT' });
	assert.equal((await call('allocate', { fullProjectPath: foreign, retentionClass: 'scratch' })).isError, true);
	await assert.rejects(stat(state), { code: 'ENOENT' });

	const project = body(await call('resolve'));
	assert.deepEqual(project, await (await openManagedTempAuthority(state)).resolve(checkout));
	const lease = body(await call('allocate', { retentionClass: 'evidence' })) as unknown as TempLease;
	assert.equal(lease.entry.projectKey, project['projectKey']);
	assert.ok((await stat(lease.entry.path)).isDirectory());
	assert.equal((await call('renew', { fullProjectPath: other, leaseId: lease.leaseId })).isError, true);
	await assert.rejects(rpc(daemon.sock, 'temp.renew', { fullProjectPath: checkout, leaseId: lease.leaseId },
		{ label: 'mcp', pid: mcp.pid }), /owner does not match/);
	assert.equal(body(await call('renew', { leaseId: lease.leaseId }))['leaseId'], lease.leaseId);

	const hold = body(await call('pin', { entryId: lease.entry.id })) as unknown as TempEvidenceHold;
	assert.deepEqual(body(await call('release', { leaseId: lease.leaseId })), { ok: true });
	assert.equal((await call('pin', { fullProjectPath: other, entryId: lease.entry.id })).isError, true);
	assert.deepEqual(body(await call('retire_pin', {
		entryId: lease.entry.id, ...hold, disposition: 'published',
	})), { ok: true });
	const mcpLaunch = body(await call('allocate', { retentionClass: 'scratch' })) as unknown as TempLease;
	const mcpPrep = body(await call('prepare_launch', { leaseId: mcpLaunch.leaseId }));
	const reservationId = mcpPrep['reservationId'];
	assert.ok(typeof reservationId === 'string' && reservationId.startsWith(`${mcpLaunch.leaseId}.`));
	assert.deepEqual(Object.keys(mcpPrep), ['reservationId']);
	assert.equal((await call('release', { leaseId: mcpLaunch.leaseId })).isError, true);
	const argv = [process.execPath, '-e', 'process.stdout.write(process.env.TMPDIR + "\\n" + process.cwd())'];
	const open = { fullProjectPath: checkout, reservationId };
	await assert.rejects(rpc(daemon.sock, 'temp.openLaunch', open, { label: 'mcp', pid: mcp.pid }), /owner does not match/);
	await assert.rejects(rpc(daemon.sock, 'temp.confirmLaunch', open, { label: 'mcp', pid: mcp.pid }), /owner does not match/);
	assert.equal((await call('run_launch', { fullProjectPath: other, reservationId, argv })).isError, true);
	assert.equal(approvalMessages.length, 0);
	const otherHost = await startMcp(home, checkout, 'other-host', supervisorEnv, () => {
		assert.fail('a different launch owner must be rejected before command approval');
	});
	clients.push(otherHost);
	const wrongOwner = await otherHost.client.callTool({ name: 'insrc_temp_run_launch', arguments: { ...open, argv } });
	assert.equal(wrongOwner.isError, true);
	assert.match(JSON.stringify(wrongOwner.content), /owner does not match/);
	const noApproval = await startMcp(home, checkout, 'unsupported-host', supervisorEnv);
	clients.push(noApproval);
	assert.deepEqual(body(await noApproval.client.callTool({
		name: 'insrc_temp_readiness', arguments: { fullProjectPath: checkout, operation: 'launch' },
	})), { status: 'unsupported' });
	const unavailable = await noApproval.client.callTool({ name: 'insrc_temp_run_launch', arguments: { ...open, argv } });
	assert.equal(unavailable.isError, true);
	assert.match(JSON.stringify(unavailable.content), /requires host command approval/);
	const declined = await call('run_launch', { reservationId, argv });
	assert.equal(declined.isError, true);
	assert.match(JSON.stringify(declined.content), /declined by the host/);
	assert.equal((await call('release', { leaseId: mcpLaunch.leaseId })).isError, true);
	approved = true;
	const result = body(await call('run_launch', { reservationId, argv }));
	assert.equal(result['exitCode'], 0);
	assert.equal(result['stdout'], `${mcpLaunch.entry.path}\n${checkout}`);
	assert.equal(approvalMessages.length, 2);
	assert.ok(approvalMessages.every(message => message.includes(JSON.stringify(argv))));
	assert.equal((await call('run_launch', { reservationId, argv })).isError, true);
	assert.deepEqual(body(await call('release', { leaseId: mcpLaunch.leaseId })), { ok: true });

	const draft = await rpc(daemon.sock, 'temp.allocate', { fullProjectPath: checkout, retentionClass: 'scratch' }) as TempLease;
	const prepared = await rpc(daemon.sock, 'temp.prepareLaunch', { fullProjectPath: checkout, leaseId: draft.leaseId }) as LaunchReservation;
	const refused = { reservationId: prepared.reservationId, monitor: { pid: process.pid, identity: 'unrelated-launcher' } };
	await assert.rejects(rpc(daemon.sock, 'temp.bindBorrower', { fullProjectPath: other, ...refused }), /different checkout/);
	await assert.rejects(rpc(daemon.sock, 'temp.bindBorrower', {
		fullProjectPath: checkout, ...refused, reservationId: `${draft.leaseId}.${randomUUID()}`,
	}), /cannot be bound/);
	await assert.rejects(rpc(daemon.sock, 'temp.release', { fullProjectPath: checkout, leaseId: draft.leaseId }), /remains protected/);
	const native = spawn(binary, [
		MANAGED_TEMP_LAUNCH_MODE, prepared.receiptDirectory, prepared.token, String(process.pid), '/bin/false',
	], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
	const exited = once(native, 'exit');
	const gate = native.stdio[3] as Duplex;
	try {
		await once(gate, 'data');
		assert.ok(native.pid);
		const identity = readProcessIdentity(native.pid);
		assert.ok(identity);
		const request = {
			fullProjectPath: checkout, reservationId: prepared.reservationId,
			monitor: { pid: native.pid, identity: identity.startedAt },
		};
		assert.deepEqual(await rpc(daemon.sock, 'temp.bindBorrower', request), { ok: true });
		const local = new ManagedTempOwnership(await openManagedTempAuthority(state), { leaseMs: 1000 });
		const arm = await local.armBorrower(prepared.reservationId, { owner: currentManagedTempOwner(), monitor: request.monitor });
		gate.write(`GO ${arm}\nENV 0\n`);
		await exited;
		await local.confirmQuiescence(prepared.reservationId);
		await assert.rejects(rpc(daemon.sock, 'temp.bindBorrower', request), /cannot be bound/);
		assert.deepEqual(await rpc(daemon.sock, 'temp.release', { fullProjectPath: checkout, leaseId: draft.leaseId }), { ok: true });
	} finally {
		gate.destroy();
		await exited;
	}

	const binding = join(state, 'binding.json');
	const payloadEntries = await readdir(join(base, '.insrc', 'temp'));
	await writeFile(binding, '{broken');
	assert.deepEqual(body(await call('readiness')), { status: 'failed' });
	await daemon.stop();
	assert.deepEqual(body(await call('readiness')), { status: 'unreachable' });

	const unsupported = await startDaemon(home, { env: {
		TMPDIR: base, INSRC_MANAGED_TEMP_STATE: state,
		INSRC_TEST_HOOKS: '1', INSRC_TEST_MANAGED_TEMP_SUPERVISOR: join(root, 'missing-supervisor'),
	} });
	daemons.push(unsupported);
	assert.deepEqual(body(await call('readiness')), { status: 'unsupported' });
	assert.deepEqual(await readdir(join(base, '.insrc', 'temp')), payloadEntries);
});
