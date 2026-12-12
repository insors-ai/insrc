/**
 * Story E20260926f9563bf5:S001 / t2 — sc2 additive widening.
 *
 * Pins the additive-only contract change: ToolCallEvent gains an optional
 * `command`, and TURN_EVENT_KINDS reserves 'approval-request' (TurnEventKind
 * derives it) — with every existing kind unchanged (k2).
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/stream-events.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TURN_EVENT_KINDS, type TurnEvent, type TurnEventKind } from '../stream-events.js';
import { contractTurnEvents } from '../protocol-contract.js';

test("TURN_EVENT_KINDS reserves 'approval-request' alongside every prior kind (additive)", () => {
  // Every pre-S001 kind is still present, unchanged.
  for (const k of ['assistant-delta', 'tool-call', 'file-edit', 'status', 'done', 'error']) {
    assert.ok(TURN_EVENT_KINDS.includes(k as TurnEventKind), `existing kind ${k} still present (k2)`);
  }
  assert.ok(TURN_EVENT_KINDS.includes('approval-request'), "'approval-request' is reserved");
  // TurnEventKind derives from the array, so the reserved string is part of the type.
  const reserved: TurnEventKind = 'approval-request';
  assert.equal(reserved, 'approval-request');
});

test('ToolCallEvent accepts an optional command; a command-less tool-call is still valid (additive)', () => {
  // With a command (the new field).
  const withCmd: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls -la' };
  assert.equal(withCmd.kind === 'tool-call' ? withCmd.command : undefined, 'ls -la');
  // Without a command — the pre-S001 shape still typechecks and carries no command (k2).
  const noCmd: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'grep' };
  assert.equal(noCmd.kind === 'tool-call' ? noCmd.command : 'x', undefined);
  // An MCP tool-call is unchanged and may also carry a command.
  const mcp: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'x', mcp: { server: 'insrc', name: 'insrc_analyze_step' } };
  assert.equal(mcp.kind === 'tool-call' ? mcp.command : 'x', undefined);
});

test('every existing TurnEvent kind still constructs with its original shape (no shape drift, k2)', () => {
  const samples: TurnEvent[] = [
    { kind: 'assistant-delta', turnId: 't', text: 'hi' },
    { kind: 'tool-call', turnId: 't', tool: 'grep' },
    { kind: 'file-edit', turnId: 't', path: 'a.ts', diff: { path: 'a.ts', hunks: [] } },
    { kind: 'status', turnId: 't', phase: 'thinking' },
    { kind: 'done', turnId: 't', ok: true },
    { kind: 'error', turnId: 't', message: 'boom' },
  ];
  assert.equal(samples.length, 6);
  // the compile-time contract (protocol-contract.ts, typechecked with the plugin sources) pins one
  // representative per CURRENT kind: every kind in the runtime array must appear there
  for (const kind of TURN_EVENT_KINDS) {
    assert.ok(contractTurnEvents.some((e) => e.kind === kind), `contract covers TurnEvent kind ${kind}`);
  }
  assert.equal(contractTurnEvents.length, TURN_EVENT_KINDS.length, 'contract pins exactly the runtime kinds');
});

test('S004: ApprovalRequestEvent is a valid TurnEvent member with its reserved kind + correlation fields', () => {
  // The kind was reserved by S001; S004 fills the concrete union member.
  const ev: TurnEvent = {
    kind: 'approval-request',
    turnId: 't',
    requestId: 'req-1',
    title: 'Run a shell command',
    detail: 'rm -rf build/',
  };
  assert.equal(ev.kind, 'approval-request');
  // Narrow and read the correlation key + card fields.
  if (ev.kind === 'approval-request') {
    assert.equal(ev.requestId, 'req-1');
    assert.equal(ev.title, 'Run a shell command');
    assert.equal(ev.detail, 'rm -rf build/');
    assert.equal(ev.toolName, undefined);
  }
  // toolName is optional-additive: present form still typechecks.
  const withTool: TurnEvent = {
    kind: 'approval-request',
    turnId: 't',
    requestId: 'req-2',
    title: 'Edit a file',
    detail: 'src/a.ts',
    toolName: 'Edit',
  };
  assert.equal(withTool.kind === 'approval-request' ? withTool.toolName : undefined, 'Edit');
});

test('S001 (bugfix): ApprovalRequestEvent admits an optional command field; other kinds unaffected', () => {
  // WITH the new command field.
  const withCmd: TurnEvent = {
    kind: 'approval-request',
    turnId: 't',
    requestId: 'req-3',
    title: 'Permission: Bash',
    detail: 'needs your permission',
    toolName: 'Bash',
    command: 'rm -rf build',
  };
  assert.equal(withCmd.kind === 'approval-request' ? withCmd.command : undefined, 'rm -rf build');
  // WITHOUT it — the pre-fix shape still typechecks and carries no command (k2, byte-identical).
  const noCmd: TurnEvent = {
    kind: 'approval-request',
    turnId: 't',
    requestId: 'req-4',
    title: 'Permission: Write',
    detail: 'needs your permission',
    toolName: 'Write',
  };
  assert.equal(noCmd.kind === 'approval-request' ? noCmd.command : 'x', undefined);
  // Another kind is entirely unaffected by the widening.
  const other: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'grep' };
  assert.equal(other.kind, 'tool-call');
});

test("S001 (ux polish): 'tool-result' is reserved in TURN_EVENT_KINDS alongside every prior kind (additive)", () => {
  for (const k of ['assistant-delta', 'tool-call', 'file-edit', 'status', 'done', 'error', 'approval-request']) {
    assert.ok(TURN_EVENT_KINDS.includes(k as TurnEventKind), `existing kind ${k} still present (k1)`);
  }
  assert.ok(TURN_EVENT_KINDS.includes('tool-result'), "'tool-result' is reserved");
  const reserved: TurnEventKind = 'tool-result';
  assert.equal(reserved, 'tool-result');
});

test('S001 (ux polish): ToolResultEvent constructs with output + optional command/exitCode', () => {
  // Minimal shape: output only (command/exitCode omitted -> command-less, no exit code).
  const minimal: TurnEvent = { kind: 'tool-result', turnId: 't', output: 'built ok' };
  assert.equal(minimal.kind === 'tool-result' ? minimal.output : 'x', 'built ok');
  assert.equal(minimal.kind === 'tool-result' ? minimal.command : 'x', undefined);
  assert.equal(minimal.kind === 'tool-result' ? minimal.exitCode : 1, undefined);
  // Full shape: command + exitCode present.
  const full: TurnEvent = { kind: 'tool-result', turnId: 't', command: 'npm test', output: 'ok\n', exitCode: 0 };
  if (full.kind === 'tool-result') {
    assert.equal(full.command, 'npm test');
    assert.equal(full.output, 'ok\n');
    assert.equal(full.exitCode, 0);
  }
  // An empty-output tool result is still a valid event.
  const empty: TurnEvent = { kind: 'tool-result', turnId: 't', output: '' };
  assert.equal(empty.kind === 'tool-result' ? empty.output : 'x', '');
});

test("ISSUE-516707441b5dc636: 'tool-progress' is in TURN_EVENT_KINDS alongside every prior kind and the contract pins one example per kind", () => {
  for (const k of ['qa-request-candidate', 'qa-diagnostic', 'assistant-delta', 'tool-call', 'file-edit', 'status', 'done', 'error', 'tool-result', 'approval-request', 'permission-outcome', 'selection-request', 'selection-outcome']) {
    assert.ok(TURN_EVENT_KINDS.includes(k as TurnEventKind), `prior kind ${k} still present`);
  }
  assert.ok(TURN_EVENT_KINDS.includes('tool-progress'));
  for (const kind of TURN_EVENT_KINDS) {
    assert.equal(contractTurnEvents.filter((e) => e.kind === kind).length, 1, `exactly one contract example for ${kind}`);
  }
  const ev: TurnEvent = { kind: 'tool-progress', turnId: 't', callId: 'toolu_1', state: 'running', elapsedMs: 30_000, description: 'Load the model' };
  assert.equal(ev.kind, 'tool-progress');
});
