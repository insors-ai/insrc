// Starts the built daemon in a temporary HOME with daemon threads on and talks to it over its socket as two
// clients: one calls tools, the other is subscribed to approvals and answers.
// Run: node <this file> <built checkout> [parent of the temporary directory]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const checkout = resolve(process.argv[2] ?? '.');
const root = realpathSync(mkdtempSync(join(process.argv[3] ?? tmpdir(), 'insrc-smoke-')));
const home = join(root, 'home');
const repo = join(root, 'repo');
const sock = join(home, '.insrc', 'daemon.sock');
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
const say = line => process.stdout.write(`${new Date().toISOString()} ${line}\n`);
const until = async (condition, what) => {
	const end = Date.now() + 60_000;
	while (!await condition()) {
		if (Date.now() > end) throw new Error(`timed out waiting until ${what}`);
		await new Promise(r => setTimeout(r, 100));
	}
};

/** One request on its own connection; `lines` holds every line the daemon sends back for it. */
function send(client, method, params = {}, stream = false) {
	const socket = createConnection(sock);
	const lines = [];
	let buffered = '';
	let finished;
	const done = new Promise((ok, fail) => { finished = ok; socket.on('error', fail); });
	socket.on('connect', () => socket.write(`${JSON.stringify({ id: 1, method, params, stream, client: { label: client, pid: process.pid } })}\n`));
	socket.on('data', data => {
		buffered += data;
		for (let at; (at = buffered.indexOf('\n')) >= 0; buffered = buffered.slice(at + 1)) {
			const line = JSON.parse(buffered.slice(0, at));
			lines.push(line);
			if (line.stream === undefined || line.stream === 'done' || line.stream === 'error') finished(line);
		}
	});
	return { lines, done, close: () => socket.destroy() };
}
const call = async (client, method, params) => {
	const request = send(client, method, params);
	const reply = await request.done;
	request.close();
	assert.equal(reply.error, undefined, `${method}: ${JSON.stringify(reply)}`);
	return reply.result;
};
const tool = (toolId, input) => send('smoke-caller', 'tools.call', { toolId, input, repoPath: repo, caller: 'agent', approvalMode: 'auto' }, true);
const resultOf = async request => {
	const last = await request.done;
	request.close();
	assert.equal(last.stream, 'done', JSON.stringify(last));
	return last.data.result;
};

mkdirSync(join(home, '.insrc'), { recursive: true });
writeFileSync(join(home, '.insrc', 'config.json'), JSON.stringify({ daemon: { threads: { enabled: true } } }));
execFileSync('git', ['init', '--quiet', '--initial-branch=main', repo]);
git('config', 'user.email', 'test@example.invalid');
git('config', 'user.name', 'Test');
git('config', 'commit.gpgsign', 'false');
git('config', 'tag.gpgsign', 'false');
writeFileSync(join(repo, 'a.txt'), 'a\n');
git('add', 'a.txt');
git('commit', '--quiet', '-m', 'first');
git('tag', 'v-smoke');

const daemon = spawn(process.execPath, [join(checkout, 'out', 'daemon', 'index.js')], {
	cwd: checkout, env: { ...process.env, HOME: home, INSRC_REPO: '' }, stdio: 'ignore',
});
try {
	await until(async () => existsSync(sock) && await call('smoke-caller', 'daemon.status').then(() => true, () => false), 'the daemon answers');
	say(`daemon ${daemon.pid} up from ${join(checkout, 'out')}, HOME ${home}`);
	await call('smoke-caller', 'repo.add', { path: repo });

	const status = await resultOf(tool('git_status', { cwd: repo }));
	assert.equal(status.success, true, JSON.stringify(status));
	say(`git_status success=${status.success}`);

	const subscription = send('smoke-subscriber', 'approval.subscribe', {}, true);
	const asked = () => subscription.lines.map(l => l.data).find(d => d?.type === 'request');
	// The subscription has no acknowledgement; give it a moment before the call that needs it.
	await new Promise(r => setTimeout(r, 1000));

	const deletion = tool('git_tag', { cwd: repo, op: 'delete', name: 'v-smoke' });
	await until(() => asked() !== undefined, 'the subscriber is asked');
	const request = asked().request;
	assert.equal(git('tag').trim(), 'v-smoke', 'nothing is deleted before the answer');
	say(`subscriber asked: tool=${request.toolId} class=${request.approvalClass}; tag still there`);
	const answer = await call('smoke-subscriber', 'approval.answer', { requestId: request.requestId, decision: 'approve' });
	const deleted = await resultOf(deletion);
	assert.equal(deleted.success, true, JSON.stringify(deleted));
	assert.equal(git('tag').trim(), '');
	say(`answered approve (accepted=${answer.accepted}); git_tag delete success=${deleted.success}; tag gone`);
	subscription.close();
	await call('smoke-caller', 'daemon.shutdown').catch(() => {});
	say('PASS');
} finally {
	await until(() => daemon.exitCode !== null || daemon.signalCode !== null, 'the daemon exits').catch(() => daemon.kill('SIGKILL'));
	rmSync(root, { recursive: true, force: true });
}
