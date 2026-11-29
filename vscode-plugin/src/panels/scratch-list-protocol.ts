/** Closed, panel-local intents; source action authority remains the native editor. */
import { isScratchpadId } from '../../../src/shared/scratchpad-identity.js';
import { parseScratchpadListQuery } from '../../../src/shared/scratchpad-list.js';
export type ScratchListIntent =
  | { readonly type: 'scratch-list-ready'; readonly sessionId: string }
  | { readonly type: 'scratch-search'; readonly sessionId: string; readonly requestId: string; readonly query: string; readonly queryGeneration: number; readonly inputAt: number }
  | { readonly type: 'scratch-open' | 'scratch-delete'; readonly id: string; readonly sessionId: string; readonly requestId: string; readonly queryGeneration: number }
  | { readonly type: 'scratch-retry'; readonly sessionId: string; readonly requestId: string; readonly queryGeneration: number };
const closed = (value: unknown, names: readonly string[]): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(descriptors).length === names.length && names.every(name => {
    const descriptor = descriptors[name]; return !!descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
  });
};
export function parseScratchListIntent(value: unknown): ScratchListIntent | undefined {
  if (!closed(value, ['v', 'payload']) || value.v !== 1) return undefined;
  const body = value.payload;
  if (closed(body, ['type', 'sessionId']) && body.type === 'scratch-list-ready') return typeof body.sessionId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.sessionId) ? { type: body.type, sessionId: body.sessionId } : undefined;
  if (closed(body, ['type', 'sessionId', 'requestId', 'query', 'queryGeneration', 'inputAt']) && body.type === 'scratch-search') {
    if (typeof body.query !== 'string' || typeof body.inputAt !== 'number' || !Number.isFinite(body.inputAt) || body.inputAt < 0) return undefined;
    if (!parseScratchpadListQuery({ protocolVersion: 1, requestId: body.requestId, surface: 'panel', limit: 20, search: body.query })) return undefined;
  } else if (closed(body, ['type', 'sessionId', 'id', 'requestId', 'queryGeneration']) && (body.type === 'scratch-open' || body.type === 'scratch-delete')) {
    if (!isScratchpadId(body.id)) return undefined;
  } else if (!(closed(body, ['type', 'sessionId', 'requestId', 'queryGeneration']) && body.type === 'scratch-retry')) return undefined;
  if (typeof body.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(body.sessionId)) return undefined;
  if (typeof body.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(body.requestId)
    || !Number.isSafeInteger(body.queryGeneration) || (body.queryGeneration as number) < 1) return undefined;
  return body as unknown as ScratchListIntent;
}
