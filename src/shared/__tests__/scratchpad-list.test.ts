import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCRATCHPAD_LIST_CAPABILITIES, parseScratchpadListCapabilities,
  parseScratchpadListCapabilitiesRequest, parseScratchpadListQuery,
  parseScratchpadListReconcile, parseScratchpadListCancel, parseScratchpadListResult,
  parseScratchpadListReconcileResult, parseScratchpadListCancelResult,
  parseScratchpadListError, scratchpadListEncodedWithin,
  type ScratchpadListQueryRequest, type ScratchpadListResult,
} from '../scratchpad-list.js';
import { HOME_SCRATCHPAD_SCOPE } from '../scratchpad-identity.js';

const query: ScratchpadListQueryRequest = { protocolVersion: 1, requestId: 'query_1', surface: 'panel', limit: 20 };
const note = { repo: HOME_SCRATCHPAD_SCOPE, stableId: 'note.md' };
const result = (): ScratchpadListResult => ({
  protocolVersion: 1, requestId: query.requestId, indexEpoch: 'e8f2683f-049c-45e1-a434-04b4f1b131e0',
  generation: 2, status: 'ready', complete: true, totalMatches: 1, totalNotes: 1,
  unavailableCount: 0, reconciledAt: 100.5, issueCounts: {}, entries: [{
    ref: note, titleDisplay: 'Original title', titleTruncated: false, previewText: 'one\ntwo\nthree',
    previewTruncated: false, mtime: 1.5, size: 1048576, sourceDigest: 'a'.repeat(64),
  }],
});

test('scratch list protocol accepts exact capabilities and rejects extra or inconsistent declarations', () => {
  assert.deepEqual(parseScratchpadListCapabilities(JSON.parse(JSON.stringify(SCRATCHPAD_LIST_CAPABILITIES))), SCRATCHPAD_LIST_CAPABILITIES);
  for (const [key, value] of Object.entries(SCRATCHPAD_LIST_CAPABILITIES)) {
    assert.equal(parseScratchpadListCapabilities({ ...SCRATCHPAD_LIST_CAPABILITIES, [key]: typeof value === 'number' ? value + 1 : [1, 2] }), undefined, key);
  }
  assert.equal(parseScratchpadListCapabilities({ ...SCRATCHPAD_LIST_CAPABILITIES, root: '/tmp' }), undefined);
  assert.deepEqual(parseScratchpadListCapabilitiesRequest(undefined), {});
  assert.deepEqual(parseScratchpadListCapabilitiesRequest({}), {});
  for (const value of [null, [], '', { root: '/tmp' }, { protocolVersion: 1 }]) assert.equal(parseScratchpadListCapabilitiesRequest(value), undefined);
});

test('scratch list protocol rejects malformed query scope ids limits and Unicode bounds', () => {
  assert.deepEqual(parseScratchpadListQuery(query), query);
  assert.ok(parseScratchpadListQuery({ ...query, search: '🙂'.repeat(128) }));
  assert.ok(parseScratchpadListQuery({ ...query, search: ' \n ' }));
  assert.ok(parseScratchpadListQuery({ ...query, search: Array(16).fill('term').join(' ') }));
  const menu = { ...query, surface: 'menu', limit: 10 };
  assert.deepEqual(parseScratchpadListQuery(menu), menu);
  for (const patch of [
    { protocolVersion: 2 }, { requestId: '' }, { requestId: 'x'.repeat(65) }, { requestId: '../x' },
    { requestId: 1 }, { surface: 'other' }, { limit: 10 }, { limit: NaN }, { root: '/tmp' },
    { repo: '/workspace' }, { search: 5 }, { search: null }, { search: '\ud800' },
    { search: '🙂'.repeat(129) }, { search: Array(17).fill('term').join(' ') },
  ]) assert.equal(parseScratchpadListQuery({ ...query, ...patch }), undefined, JSON.stringify(patch));
  assert.equal(parseScratchpadListQuery({ ...menu, search: 'query' }), undefined);
  assert.equal(parseScratchpadListQuery(Object.assign(Object.create({ injected: true }), query)), undefined);
});

test('scratch list protocol binds reconcile refs to safe unique home identities and cancel to a closed token', () => {
  const request = { protocolVersion: 1, requestId: 'reconcile_1' };
  assert.deepEqual(parseScratchpadListReconcile(request), request);
  assert.ok(parseScratchpadListReconcile({ ...request, refs: [note] }));
  const twenty = Array.from({ length: 20 }, (_, i) => ({ ...note, stableId: 'note-' + i + '.md' }));
  assert.ok(parseScratchpadListReconcile({ ...request, refs: twenty }));
  for (const refs of [[], [note, note], Array(1), [...twenty, { ...note, stableId: 'extra.md' }], [null],
    [{ ...note, extra: true }], [{ ...note, repo: '/workspace' }],
    ...['../note.md', '.note.md', '/note.md', 'note\\x.md', 'note.txt', 'a'.repeat(253) + '.md'].map(stableId => [{ ...note, stableId }]),
  ]) assert.equal(parseScratchpadListReconcile({ ...request, refs }), undefined);
  assert.ok(parseScratchpadListReconcile({ ...request, refs: [{ ...note, stableId: 'a'.repeat(252) + '.md' }] }));
  assert.equal(parseScratchpadListReconcile({ ...request, root: '/elsewhere' }), undefined);
  assert.deepEqual(parseScratchpadListCancel(request), request);
  assert.equal(parseScratchpadListCancel({ ...request, owner: 'another-client' }), undefined);
  assert.equal(parseScratchpadListCancel({ ...request, requestId: '' }), undefined);
});

test('scratch list responses reject malformed epochs counts incomplete states and cross-request data', () => {
  assert.deepEqual(parseScratchpadListResult(result(), query), result());
  for (const patch of [
    { requestId: 'another' }, { indexEpoch: '' }, { indexEpoch: 'not-a-uuid' }, { generation: -1 },
    { generation: 1.5 }, { generation: Number.MAX_SAFE_INTEGER + 1 }, { status: 'unknown' },
    { complete: false }, { totalMatches: 2 }, { totalNotes: Infinity }, { unavailableCount: 1 },
    { reconciledAt: NaN }, { extra: true }, { issueCounts: { unknown: 1 } }, { issueCounts: { unsafe: 1 } },
    { entries: Array(1) },
  ]) assert.equal(parseScratchpadListResult({ ...result(), ...patch }, query), undefined, JSON.stringify(patch));
  const partial = { ...result(), status: 'degraded', complete: false, totalNotes: 2, unavailableCount: 1, issueCounts: { unreadable: 1 } };
  assert.ok(parseScratchpadListResult(partial, query));
  assert.equal(parseScratchpadListResult({ ...partial, complete: true }, query), undefined);
  assert.equal(parseScratchpadListResult({ ...partial, issueCounts: {} }, query), undefined);
  assert.equal(parseScratchpadListResult({ ...partial, issueCounts: { unreadable: -1, unsafe: 2 } }, query), undefined);
  assert.ok(parseScratchpadListResult({ ...result(), status: 'indexing', complete: false }, query));
  const duplicate = result();
  assert.equal(parseScratchpadListResult({ ...duplicate, totalNotes: 2, totalMatches: 2, entries: [...duplicate.entries, ...duplicate.entries] }, query), undefined);
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...result().entries[0]!, ref: { ...note, stableId: i + '.md' } }));
  assert.ok(parseScratchpadListResult({ ...result(), totalNotes: 20, totalMatches: 20, entries: many(20) }, query));
  assert.equal(parseScratchpadListResult({ ...result(), totalNotes: 21, totalMatches: 21, entries: many(21) }, query), undefined);
  const menu: ScratchpadListQueryRequest = { ...query, surface: 'menu', limit: 10 };
  assert.equal(parseScratchpadListResult({ ...result(), totalNotes: 11, totalMatches: 11, entries: many(11) }, menu), undefined);
  const request = { protocolVersion: 1 as const, requestId: query.requestId };
  const { protocolVersion, requestId, indexEpoch, generation, status } = result();
  const reconciled = { protocolVersion, requestId, indexEpoch, generation, status };
  assert.ok(parseScratchpadListReconcileResult(reconciled, request));
  assert.equal(parseScratchpadListReconcileResult({ ...reconciled, entries: [] }, request), undefined);
  assert.equal(parseScratchpadListReconcileResult({ ...reconciled, requestId: 'stale' }, request), undefined);
  assert.ok(parseScratchpadListCancelResult({ ...request, cancelled: true }, request));
  assert.ok(parseScratchpadListCancelResult({ ...request, cancelled: false }, request));
  assert.equal(parseScratchpadListCancelResult({ ...request, cancelled: true, owner: 'spoofed' }, request), undefined);
  assert.equal(parseScratchpadListCancelResult({ ...request, requestId: 'stale', cancelled: true }, request), undefined);
});

test('scratch list presentation validators enforce Unicode byte and title flags without accepting raw note payloads', () => {
  const entry = result().entries[0]!;
  const accepts = (patch: Record<string, unknown>) => parseScratchpadListResult({ ...result(), entries: [{ ...entry, ...patch }] }, query);
  assert.ok(accepts({ titleDisplay: '🙂'.repeat(127) + '…', titleTruncated: true, previewText: '\0'.repeat(16384) }));
  assert.ok(accepts({ titleDisplay: 'a'.repeat(128) }));
  for (const patch of [
    { titleDisplay: 'a'.repeat(129) }, { titleDisplay: '\ud800' }, { titleDisplay: 'short…', titleTruncated: true },
    { titleDisplay: 'a'.repeat(128), titleTruncated: true }, { titleTruncated: 1 },
    { previewText: '🙂'.repeat(4097) }, { previewText: '\udc00' }, { previewTruncated: 'yes' },
    { mtime: Infinity }, { size: 1048577 }, { size: -1 }, { sourceDigest: 'z'.repeat(64) },
    { ref: { ...note, repo: '/workspace' } }, { markdown: '# secret' },
  ]) assert.equal(accepts(patch), undefined, JSON.stringify(patch));
});

test('scratch list encoded bound includes JSON escape expansion and errors remain closed and bounded', () => {
  const boundary = '"'.repeat((2097152 - 2) / 2);
  assert.equal(scratchpadListEncodedWithin(boundary), true);
  assert.equal(scratchpadListEncodedWithin(boundary + '"'), false);
  assert.equal(scratchpadListEncodedWithin(undefined), false);
  const cyclic: { self?: unknown } = {}; cyclic.self = cyclic;
  assert.equal(scratchpadListEncodedWithin(cyclic), false);
  for (const code of ['InvalidParams', 'UnsupportedVersion', 'IndexUnavailable', 'QueryTimedOut', 'QueryCancelled', 'Busy']) assert.ok(parseScratchpadListError({ code, message: 'retry' }));
  assert.ok(parseScratchpadListError({ code: 'Busy', message: '🙂'.repeat(256) }));
  for (const error of [{ code: 'Other', message: 'retry' }, { code: 'Busy', message: '🙂'.repeat(257) }, { code: 'Busy', message: 'retry', note: 'secret' }]) assert.equal(parseScratchpadListError(error), undefined);
});
