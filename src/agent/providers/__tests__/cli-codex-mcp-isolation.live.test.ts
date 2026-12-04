import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInProcessGroup } from '../../../shared/process-group.js';
import { codexReadOnlySessionArgs, discoverCodexMcpServers } from '../cli-provider.js';

const enabled = process.env['INSRC_LIVE_TESTS'] === '1';
const repo = process.cwd();
const codex = process.env['INSRC_CODEX_BIN'] ?? 'codex';
const evidenceRoot = process.env['INSRC_CODEX_ISOLATION_EVIDENCE'];
const configPath = join(process.env['CODEX_HOME'] ?? join(homedir(), '.codex'), 'config.toml');
const configHash = () => existsSync(configPath) ? createHash('sha256').update(readFileSync(configPath)).digest('hex') : null;

// All CLI processes are owned by the existing process-group runner. This
// configuration-only probe neither dispatches a model nor copies credentials.
test('NativeCodexConfigurationIsolation', { skip: !enabled }, async () => {
 const before = configHash();
 const version = await runInProcessGroup(codex, ['--version'], { timeoutMs: 20_000, cwd: repo });
 assert.equal(version.exitCode, 0);
 const servers = await discoverCodexMcpServers(codex, repo, 20_000);
 const args = codexReadOnlySessionArgs('/unused-schema.json', repo, [], servers);
 const override = args[args.indexOf('-c') + 1]!;
 const independent = runInProcessGroup(codex, ['-C', repo, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo });
 const restricted = await runInProcessGroup(codex, ['-C', repo, '-c', override, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo });
 const baseline = await independent;
 assert.equal(restricted.exitCode, 0, 'native combined override parses');
 assert.equal(baseline.exitCode, 0);
 const states = JSON.parse(restricted.stdout) as { name: string; enabled: boolean }[];
 for (const server of servers) assert.equal(states.find(s => s.name === server.name)?.enabled, server.name === 'insrc');
 assert.deepEqual((JSON.parse(baseline.stdout) as { name: string; enabled: boolean }[]).map(s => [s.name, s.enabled]), servers.map(s => [s.name, s.enabled]));
 const fixture = mkdtempSync(join(tmpdir(), 'insrc-codex-config-proof-'));
 try {
  const name = 'review.server"quoted';
  writeFileSync(join(fixture, 'config.toml'), `mcp_servers={ insrc={command="node"}, ${JSON.stringify(name)}={command="node"}, remote={url="http://127.0.0.1:9/mcp"} }\n`, { mode: 0o600 });
  const fixtureArgs = codexReadOnlySessionArgs('/unused-schema.json', repo, [], [{ name: 'insrc', enabled: true }, { name, enabled: true, transport: { type: 'stdio', command: 'node' } }, { name: 'remote', enabled: true, transport: { type: 'streamable_http' } }]);
  const check = await runInProcessGroup(codex, ['-C', repo, '-c', fixtureArgs[fixtureArgs.indexOf('-c') + 1]!, 'mcp', 'list', '--json'], { timeoutMs: 20_000, cwd: repo, env: { ...process.env, CODEX_HOME: fixture } });
  assert.equal(check.exitCode, 0, 'native HTTP and quoted-name override parses');
  const fixtureStates = JSON.parse(check.stdout) as { name: string; enabled: boolean }[];
  assert.equal(fixtureStates.find(s => s.name === name)?.enabled, false);
  assert.equal(fixtureStates.find(s => s.name === 'remote')?.enabled, false);
  assert.equal(fixtureStates.find(s => s.name === 'insrc')?.enabled, true);
 } finally { rmSync(fixture, { recursive: true, force: true }); }
 assert.equal(configHash(), before, 'shared config bytes unchanged');
 if (evidenceRoot) {
  mkdirSync(evidenceRoot, { recursive: true });
  writeFileSync(join(evidenceRoot, 'configuration.json'), JSON.stringify({ cliVersion: version.stdout.trim(), configHashBefore: before, configHashAfter: configHash(), states: states.map(s => ({ name: s.name, enabled: s.enabled })), independentSnapshotUnchanged: true, fixturePassed: true, overrideShape: 'one combined MCP table; enabled stdio peers disabled with command; HTTP peers disabled without URL copy' }, null, 2));
 }
});
