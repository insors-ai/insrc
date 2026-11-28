/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic unify-vibe-one-plain-cli-adapter, s4/t2: VibeConfigAccess's read-only
 * half (declaresServer/entries) over a REAL smol-toml parse, not line-based
 * heuristics.
 *
 * Run: npx tsx --test src/shared/__tests__/vibe-config-access.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVibeConfigAccess, type VibeConfigFs } from '../vibe-config-access.js';

const fsOver = (text: string | undefined): VibeConfigFs => ({ read: () => text });

test('ac1: declaresServer/entries answer correctly against configs with quoted table names, inline tables, multiline strings and comments', () => {
  const text = `
[["mcp_servers"]]
"name" = "insrc"
command = "node"
args = ["mcp.js"]

# a comment before another server, and a quoted sub-table name below
[[mcp_servers]]
name = "other"
command = "foo"
args = ["a", """
multiline
string
""", "b"]

["mcp_servers"."env"]
SOME = "value"

meta = { version = "1", nested = { a = 1 } }

[unrelated."dotted.name"]
foo = "bar"
`;
  const access = createVibeConfigAccess('/x/config.toml', fsOver(text));
  assert.equal(access.declaresServer('insrc'), true);
  assert.equal(access.declaresServer('other'), true);
  assert.equal(access.declaresServer('nope'), false, 'an unrelated table name is never mistaken for a server');
  assert.deepEqual(access.entries, [
    { name: 'insrc', command: 'node', args: ['mcp.js'] },
    { name: 'other', command: 'foo', args: ['a', 'multiline\nstring\n', 'b'] },
  ], 'the multiline string is a real value, the comment and the quoted/inline tables elsewhere never leak into the entries');
});

test('a missing file reads as no entries, never thrown', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver(undefined));
  assert.deepEqual(access.entries, []);
  assert.equal(access.declaresServer('insrc'), false);
});

test('malformed (unparseable) TOML reads as no entries, never thrown', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver('not valid toml {{{'));
  assert.deepEqual(access.entries, []);
  assert.equal(access.declaresServer('insrc'), false);
});

test('a file with no mcp_servers table reads as no entries', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver('[other]\nfoo = "bar"\n'));
  assert.deepEqual(access.entries, []);
});

test('entries re-reads the file on every access, reflecting whatever is currently on disk', () => {
  let text = '[[mcp_servers]]\nname = "insrc"\n';
  const fs: VibeConfigFs = { read: () => text };
  const access = createVibeConfigAccess('/x/config.toml', fs);
  assert.equal(access.declaresServer('insrc'), true);
  text = '[[mcp_servers]]\nname = "other"\n';
  assert.equal(access.declaresServer('insrc'), false);
  assert.equal(access.declaresServer('other'), true);
});

test('a server entry with a non-string command/args (invalid data) omits those fields rather than fabricating them', () => {
  const text = '[[mcp_servers]]\nname = "insrc"\ncommand = 1\nargs = "not-an-array"\n';
  const access = createVibeConfigAccess('/x/config.toml', fsOver(text));
  assert.deepEqual(access.entries, [{ name: 'insrc' }]);
});
