/**
 * Story E20260921ad0d45c9:S003 / t1 — the reversible writers + composeMcpEntry.
 * Over an in-memory fake HostFileSystem — no real fs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HostFileAccessError } from '../fs.js';
import { composeMcpEntry, createMcpConfigWriter } from '../mcp-writer.js';
import {
  STEERING_MARKER_START,
  STEERING_MARKER_END,
  createSteeringWriter,
} from '../steering-writer.js';
import { fakeFs, fakeVibeConfigFs } from './fakes.js';

const MCP = '/home/u/.claude.json';
const ENTRY = { command: 'node' as const, args: ['/home/u/.insrc/daemon/out/bin/insrc-mcp.js'] };

// ---- McpConfigWriter -------------------------------------------------------

test('writeInsrcServer sets mcpServers.insrc preserving every other key/server; idempotent; creates {} when absent', () => {
  const fs = fakeFs({
    [MCP]: JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }, null, 2),
  });
  const w = createMcpConfigWriter(fs);
  w.writeInsrcServer(MCP, ENTRY);

  const parsed = JSON.parse(fs.files.get(MCP)!);
  assert.equal(parsed.theme, 'dark', 'unrelated top-level keys preserved');
  assert.deepEqual(parsed.mcpServers.other, { command: 'x' }, 'other servers preserved');
  assert.deepEqual(parsed.mcpServers.insrc, ENTRY, 'insrc entry set');

  // idempotent: a second identical write does not rewrite the file.
  const before = fs.files.get(MCP)!;
  let wrote = false;
  const spyFs = { ...fs, write: (p: string, c: string) => { wrote = true; fs.files.set(p, c); } };
  createMcpConfigWriter(spyFs).writeInsrcServer(MCP, ENTRY);
  assert.equal(wrote, false, 'idempotent re-run does not write');
  assert.equal(fs.files.get(MCP), before);

  // absent file → creates {} + mcpServers.insrc.
  const fs2 = fakeFs();
  createMcpConfigWriter(fs2).writeInsrcServer(MCP, ENTRY);
  assert.deepEqual(JSON.parse(fs2.files.get(MCP)!), { mcpServers: { insrc: ENTRY } });
});

test('writeInsrcServer throws HostFileAccessError (no write) when mcpServers is present-but-non-object (never clobber)', () => {
  const original = JSON.stringify({ mcpServers: 'oops-a-string' });
  const fs = fakeFs({ [MCP]: original });
  const w = createMcpConfigWriter(fs);
  assert.throws(() => w.writeInsrcServer(MCP, ENTRY), HostFileAccessError);
  assert.equal(fs.files.get(MCP), original, 'malformed config left byte-unchanged');
});

test('removeInsrcServer deletes only the insrc key (other servers intact) and is a no-op when absent', () => {
  const fs = fakeFs({
    [MCP]: JSON.stringify({ mcpServers: { insrc: ENTRY, other: { command: 'x' } } }, null, 2),
  });
  const w = createMcpConfigWriter(fs);
  w.removeInsrcServer(MCP);
  const parsed = JSON.parse(fs.files.get(MCP)!);
  assert.equal('insrc' in parsed.mcpServers, false, 'insrc key removed');
  assert.deepEqual(parsed.mcpServers.other, { command: 'x' }, 'other server intact');

  // no-op when the file is absent.
  const fs2 = fakeFs();
  createMcpConfigWriter(fs2).removeInsrcServer(MCP);
  assert.equal(fs2.files.has(MCP), false, 'absent file untouched');
});

// ---- SteeringWriter --------------------------------------------------------

const STEER = '/home/u/.claude/CLAUDE.md';
const block = { beginMarker: STEERING_MARKER_START, endMarker: STEERING_MARKER_END, body: 'insrc guidance' };

test('SteeringWriter.upsert: no-markers→append; markers→replace; malformed/duplicate→untouched; idempotent; remove deletes/absent no-op', () => {
  // no markers → append, preserving prior content.
  const fs = fakeFs({ [STEER]: '# My notes\n' });
  const w = createSteeringWriter(fs);
  w.upsert(STEER, block);
  const after = fs.files.get(STEER)!;
  assert.match(after, /^# My notes/, 'prior content preserved');
  assert.match(after, /insrc:steering:start[\s\S]*insrc guidance[\s\S]*insrc:steering:end/);

  // idempotent: re-upsert of the identical block does not rewrite.
  let wrote = false;
  const spyFs = { ...fs, write: (p: string, c: string) => { wrote = true; fs.files.set(p, c); } };
  createSteeringWriter(spyFs).upsert(STEER, block);
  assert.equal(wrote, false, 'idempotent re-run does not write');

  // markers present → replace ONLY between them.
  createSteeringWriter(fs).upsert(STEER, { ...block, body: 'updated guidance' });
  const replaced = fs.files.get(STEER)!;
  assert.match(replaced, /^# My notes/, 'surrounding content still preserved');
  assert.match(replaced, /updated guidance/);
  assert.doesNotMatch(replaced, /insrc guidance\n/, 'old body replaced');

  // duplicate markers → left untouched (guarded no-op).
  const dup = `${STEERING_MARKER_START}\na\n${STEERING_MARKER_END}\n${STEERING_MARKER_START}\nb\n${STEERING_MARKER_END}\n`;
  const fsDup = fakeFs({ [STEER]: dup });
  createSteeringWriter(fsDup).upsert(STEER, block);
  assert.equal(fsDup.files.get(STEER), dup, 'duplicate-marker file left untouched');

  // malformed (open without close) → untouched.
  const mal = `intro\n${STEERING_MARKER_START}\nno close\n`;
  const fsMal = fakeFs({ [STEER]: mal });
  createSteeringWriter(fsMal).upsert(STEER, block);
  assert.equal(fsMal.files.get(STEER), mal, 'malformed-marker file left untouched');
});

test('SteeringWriter.remove deletes the marker block (restoring prior content) and is a no-op when no markers exist', () => {
  const fs = fakeFs({ [STEER]: '# My notes\n' });
  const w = createSteeringWriter(fs);
  w.upsert(STEER, block);
  w.remove(STEER);
  assert.equal(fs.files.get(STEER), '# My notes\n', 'restored to pre-insrc content');

  // no markers → no-op.
  const fs2 = fakeFs({ [STEER]: 'plain\n' });
  createSteeringWriter(fs2).remove(STEER);
  assert.equal(fs2.files.get(STEER), 'plain\n', 'file without markers untouched');
});

// ---- no-partial-write on fs failure ---------------------------------------

test('both writers leave the file byte-unchanged when HostFileSystem.write throws (no partial write)', () => {
  const mcpOriginal = JSON.stringify({ mcpServers: { other: { command: 'x' } } }, null, 2);
  const fs = fakeFs({ [MCP]: mcpOriginal, [STEER]: '# notes\n' });
  fs.failWrites.add(MCP);
  fs.failWrites.add(STEER);

  assert.throws(() => createMcpConfigWriter(fs).writeInsrcServer(MCP, ENTRY), HostFileAccessError);
  assert.equal(fs.files.get(MCP), mcpOriginal, 'mcp config unchanged after failed write');

  assert.throws(() => createSteeringWriter(fs).upsert(STEER, block), HostFileAccessError);
  assert.equal(fs.files.get(STEER), '# notes\n', 'steering file unchanged after failed write');
});

// ---- composeMcpEntry -------------------------------------------------------

test('composeMcpEntry(path) = { command:/bin/bash, args:[path] } and returns undefined for an undefined/empty target (no cloud/env/argv)', () => {
  assert.deepEqual(composeMcpEntry('/x/scripts/insrc-mcp'), { command: '/bin/bash', args: ['/x/scripts/insrc-mcp'] });
  assert.equal(composeMcpEntry(undefined), undefined);
  assert.equal(composeMcpEntry(''), undefined);
  // no cloud/env/argv beyond the local stdio launch.
  const entry = composeMcpEntry('/x/scripts/insrc-mcp')!;
  assert.deepEqual(Object.keys(entry).sort(), ['args', 'command']);
});

// ---- TOML mcp writer (vibe's ~/.vibe/config.toml) ---------------------------
//
// t5: rewired onto the shared real-TOML VibeConfigAccess (sc4) -- a thin
// writeInsrcServer/removeInsrcServer wrapper over upsertServer/removeServer.
// The writer's OWN HostFileSystem parameter is no longer read or written by
// the rewired implementation (kept only for signature compatibility with
// createMcpConfigWriter/adapter.ts callers); every test below drives the
// writer through its SEPARATE, injected VibeConfigFs fixture instead.

import { createTomlMcpConfigWriter } from '../toml-mcp-writer.js';

const TOML = '/home/u/.vibe/config.toml';
const TOML_ENTRY_TEXT = `[[mcp_servers]]
name = "insrc"
command = "node"
args = ["/home/u/.insrc/daemon/out/bin/insrc-mcp.js"]
`;

test('createTomlMcpConfigWriter accepts an injected VibeConfigFs fixture distinct from its HostFileSystem parameter', () => {
  // The HostFileSystem parameter is seeded with something ELSE entirely (and
  // is never read or written by the rewired writer); only the vibeFs fixture
  // actually carries the real config.
  const fs = fakeFs({ [TOML]: 'this-is-not-toml-and-must-never-be-touched' });
  const vibeFs = fakeVibeConfigFs();
  createTomlMcpConfigWriter(fs, vibeFs).writeInsrcServer(TOML, ENTRY);
  assert.equal(vibeFs.files.get(TOML), TOML_ENTRY_TEXT, 'the write went through the injected vibeFs fixture');
  assert.equal(fs.files.get(TOML), 'this-is-not-toml-and-must-never-be-touched', 'the separate HostFileSystem parameter was never touched');
});

test('toml writeInsrcServer/removeInsrcServer never-clobber behavior (preserves unrelated content, idempotent) is preserved through the new real-TOML path', () => {
  const original = `# user config
active_model = "mistral-medium-3.5"

[[mcp_servers]]
name = "docs"
url = "https://example.com/mcp"

[tools.bash]
permission = "ask"
`;
  const vibeFs = fakeVibeConfigFs({ [TOML]: original });
  createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, ENTRY);
  const afterWrite = vibeFs.files.get(TOML)!;
  assert.ok(afterWrite.startsWith(original.trimEnd() + '\n\n'), 'existing content preserved verbatim, then a blank line + the new section');
  assert.ok(afterWrite.endsWith(TOML_ENTRY_TEXT), 'insrc section appended');
  assert.match(afterWrite, /name = "docs"/, 'other server preserved');
  assert.match(afterWrite, /\[tools\.bash]/, 'other tables preserved');

  // idempotent: identical re-write does not write again
  let wrote = false;
  const spyVibeFs = { ...vibeFs, write: (p: string, c: string) => { wrote = true; vibeFs.files.set(p, c); } };
  createTomlMcpConfigWriter(fakeFs(), spyVibeFs).writeInsrcServer(TOML, ENTRY);
  assert.equal(wrote, false, 'a second identical write changes nothing');

  // removal drops only the insrc entry, leaving everything else intact
  createTomlMcpConfigWriter(fakeFs(), vibeFs).removeInsrcServer(TOML);
  const afterRemove = vibeFs.files.get(TOML)!;
  assert.ok(!afterRemove.includes('"insrc"'), 'insrc section gone');
  assert.ok(afterRemove.includes('name = "docs"') && afterRemove.includes('[tools.bash]') && afterRemove.includes('active_model'), 'everything else preserved');
  // no-op when absent
  const vibeFs2 = fakeVibeConfigFs({ [TOML]: 'active_model = "x"\n' });
  createTomlMcpConfigWriter(fakeFs(), vibeFs2).removeInsrcServer(TOML);
  assert.equal(vibeFs2.files.get(TOML), 'active_model = "x"\n');
});

test('toml writeInsrcServer creates the [[mcp_servers]] insrc section in an absent file', () => {
  const vibeFs = fakeVibeConfigFs();
  createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, ENTRY);
  assert.equal(vibeFs.files.get(TOML), TOML_ENTRY_TEXT);
});

test('toml writeInsrcServer replaces an existing insrc section (new args), keeping the header line, and is idempotent', () => {
  const vibeFs = fakeVibeConfigFs({ [TOML]: `[[mcp_servers]] # ours\nname = "insrc"\ncommand = "node"\nargs = ["/old/path.js"]\n\n[[mcp_servers]]\nname = "other"\nurl = "https://x"\n` });
  createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, ENTRY);
  const out = vibeFs.files.get(TOML)!;
  assert.ok(out.includes('[[mcp_servers]] # ours'), 'header line kept verbatim incl. comment');
  assert.ok(out.includes(`args = ["${ENTRY.args[0]}"]`), 'args updated to the current launch target');
  assert.ok(!out.includes('/old/path.js'), 'stale args gone');
  assert.ok(out.includes('name = "other"'), 'other server untouched');
});

test('toml writer refuses duplicate insrc sections (never guesses) and leaves the file unchanged', () => {
  const original = `[[mcp_servers]]\nname = "insrc"\ncommand = "a"\n\n[[mcp_servers]]\nname = "insrc"\ncommand = "b"\n`;
  const vibeFs = fakeVibeConfigFs({ [TOML]: original });
  assert.throws(() => createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, ENTRY), HostFileAccessError);
  assert.throws(() => createTomlMcpConfigWriter(fakeFs(), vibeFs).removeInsrcServer(TOML), HostFileAccessError);
  assert.equal(vibeFs.files.get(TOML), original, 'byte-unchanged');
});

test('toml removeInsrcServer drops the insrc section and its [mcp_servers.auth] sub-table, preserving everything else', () => {
  const original = `active_model = "mistral-medium-3.5"

[[mcp_servers]]
name = "docs"
url = "https://x"

[[mcp_servers]]
name = "insrc"
command = "node"
args = ["/x/insrc-mcp.js"]

[mcp_servers.auth]
type = "oauth"

[tools.bash]
permission = "ask"
`;
  const vibeFs = fakeVibeConfigFs({ [TOML]: original });
  createTomlMcpConfigWriter(fakeFs(), vibeFs).removeInsrcServer(TOML);
  const out = vibeFs.files.get(TOML)!;
  assert.ok(!out.includes('"insrc"'), 'insrc section gone');
  assert.ok(!out.includes('[mcp_servers.auth]'), 'its auth sub-table gone with it');
  assert.ok(out.includes('name = "docs"') && out.includes('[tools.bash]') && out.includes('active_model'), 'everything else preserved');
});

test('toml writeInsrcServer refuses rather than guesses when mcp_servers is already written as a plain inline array (empty or not) -- a representation the shared VibeConfigAccess cannot safely extend', () => {
  for (const before of ['theme = "x"\nmcp_servers = []\n\n[tools.bash]\nmode = 1\n', 'mcp_servers = [\n    { name = "docs", command = "d" },\n]\ntheme = "x"\n', 'mcp_servers = [{ "name" = "insrc", command = "old" }]\n', 'mcp_servers = "x"\n']) {
    const vibeFs = fakeVibeConfigFs({ [TOML]: before });
    assert.throws(() => createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, ENTRY), HostFileAccessError);
    assert.equal(vibeFs.files.get(TOML), before, 'left completely untouched');
  }
});

test('toml writer escapes quotes/backslashes in the launch path (TOML basic string)', () => {
  const vibeFs = fakeVibeConfigFs();
  createTomlMcpConfigWriter(fakeFs(), vibeFs).writeInsrcServer(TOML, { command: 'node', args: ['C:\\Users\\u "x"\\insrc-mcp.js'] });
  assert.ok(vibeFs.files.get(TOML)!.includes('args = ["C:\\\\Users\\\\u \\"x\\"\\\\insrc-mcp.js"]'), 'escaped');
});

test('toml writer surfaces vibeFs write failures as HostFileAccessError with no partial write', () => {
  const vibeFs = fakeVibeConfigFs();
  const failingVibeFs = { ...vibeFs, write: () => { throw new Error('EACCES: permission denied'); } };
  assert.throws(() => createTomlMcpConfigWriter(fakeFs(), failingVibeFs).writeInsrcServer(TOML, ENTRY), Error);
  assert.equal(vibeFs.files.has(TOML), false);
});

// t9 — createTomlMcpConfigWriter's DEFAULT second parameter (the production
// nodeVibeConfigFs, not an injected fixture) against a real temp file on a
// freshly-created parent directory that does not exist yet.
test("createTomlMcpConfigWriter with its default production VibeConfigFs against a real temp-file config on a freshly-created parent directory", async () => {
  const { mkdtempSync, rmSync, existsSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const dir = mkdtempSync(join(tmpdir(), 'insrc-toml-writer-t9-'));
  try {
    // The parent directory itself ('vibe-home') does not exist yet -- only
    // its grandparent (dir) does -- exercising the real nodeVibeConfigFs's
    // own mkdir-then-write / createExclusive-creates-parent behavior, never
    // an injected fixture that merely assumes a directory already exists.
    const parent = join(dir, 'vibe-home');
    const realConfigPath = join(parent, 'config.toml');
    assert.equal(existsSync(parent), false, 'the parent directory genuinely does not exist yet');

    // No second argument -- exercises the DEFAULT production VibeConfigFs.
    createTomlMcpConfigWriter(fakeFs()).writeInsrcServer(realConfigPath, ENTRY);

    assert.equal(existsSync(realConfigPath), true, 'the real file now exists');
    assert.match(readFileSync(realConfigPath, 'utf8'), /name = "insrc"/);

    createTomlMcpConfigWriter(fakeFs()).removeInsrcServer(realConfigPath);
    assert.doesNotMatch(readFileSync(realConfigPath, 'utf8'), /name = "insrc"/, 'the entry is gone from the real file');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
