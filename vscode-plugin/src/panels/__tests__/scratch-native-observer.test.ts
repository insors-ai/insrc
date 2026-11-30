import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';

test('native observation is context fenced without bringing a window forward or delivering input', async context => {
  const methods: string[] = [];
  class Socket extends EventTarget {
    constructor(_url: string) { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }
    send(raw: string): void {
      const request = JSON.parse(raw); methods.push(request.method);
      queueMicrotask(() => {
        if (request.method === 'Runtime.enable') this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, uniqueId: 'owned-document' } } }) }));
        const result = request.method === 'Target.getTargets' ? { targetInfos: [] } : request.method === 'Runtime.evaluate'
          ? { result: { value: request.params.expression.includes('getBoundingClientRect') ? { x: 0, y: 0, width: 50, height: 20 } : { observed: true } } } : {};
        if (request.method === 'Runtime.evaluate') assert.equal(request.params.uniqueContextId, 'owned-document');
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: request.id, result }) }));
      });
    }
    close(): void {}
  }
  context.mock.method(globalThis, 'fetch', async () => ({ json: async () => [{ type: 'page', webSocketDebuggerUrl: 'ws://owned' }] }));
  const original = globalThis.WebSocket;
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  context.after(() => { globalThis.WebSocket = original; });
  assert.deepEqual(await nativeBrowserAction(1, '.scratch-pane', { mode: 'observe', contextFence: 'owned-document', expression: 'return {observed:true};' }),
    { value: { observed: true }, contextFence: 'owned-document' });
  assert.ok(!methods.some(method => method === 'Page.bringToFront' || method.startsWith('Input.')));
  const before = methods.length;
  await assert.rejects(nativeBrowserAction(1, '.scratch-pane', { mode: 'observe', text: 'never delivered' }), /cannot deliver input/);
  assert.equal(methods.length, before);
});
