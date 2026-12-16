import { lstatSync, readFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { setTimeout as delay } from 'node:timers/promises';
import type { DaemonIdentityRecord } from '../../../../src/installer/daemon-identity-record.js';

interface GatewayPeer {
  home: string;
  endpoint: string;
  installationId: string;
  releaseId: string;
  instanceId: string;
}

function boundSocket(peer: GatewayPeer): DaemonIdentityRecord['socket'] | undefined {
  try {
    const record = JSON.parse(readFileSync(join(peer.home, 'install', 'daemon-identity.json'), 'utf8')) as DaemonIdentityRecord;
    const { identity, endpoint } = record.ready;
    const socket = lstatSync(peer.endpoint, { bigint: true });
    if (record.schemaVersion === 1 && identity.state === 'ready' && identity.installationId === peer.installationId
      && identity.releaseId === peer.releaseId && identity.instanceId === peer.instanceId && endpoint.address === peer.endpoint
      && socket.isSocket() && String(socket.dev) === record.socket.device && String(socket.ino) === record.socket.inode) {
      return record.socket;
    }
  } catch {
    // The installer can remove or replace the identity and socket during a transition.
  }
  return undefined;
}

/** Observe the packaged extension's own RPC. The fixture never generates a daemon request. */
export async function observeDetailedStatus(peer: GatewayPeer, invoke: () => PromiseLike<unknown>, timeoutMs: number) {
  type Observation = Pick<GatewayPeer, 'releaseId' | 'instanceId'> & {
    requestId: number;
    socket: DaemonIdentityRecord['socket'];
  };
  let observed: Observation | undefined;
  const replyReceived = new AbortController();
  const detach = new Set<() => void>();
  const connect = Socket.prototype.connect;
  Socket.prototype.connect = function (this: Socket, ...args: unknown[]): Socket {
    const result = Reflect.apply(connect, this, args) as Socket;
    const first: unknown = Array.isArray(args[0]) ? args[0][0] : args[0];
    const address = typeof first === 'object' && first !== null && 'path' in first ? first.path : first;
    if (address !== peer.endpoint) return result;

    const socket = this;
    const write = socket.write;
    const originalWrite = Object.getOwnPropertyDescriptor(socket, 'write');
    let request: { id: number; socket: DaemonIdentityRecord['socket'] } | undefined;
    const decoder = new StringDecoder('utf8');
    let pending = '';
    const undo = () => {
      socket.off('data', receive);
      socket.off('close', undo);
      if (originalWrite) Object.defineProperty(socket, 'write', originalWrite);
      else Reflect.deleteProperty(socket, 'write');
      detach.delete(undo);
    };
    const receive = (chunk: Buffer | string) => {
      if (!request) return;
      pending += typeof chunk === 'string' ? chunk : decoder.write(chunk);
      if (pending.length > 1024 * 1024) { undo(); return; }
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        try {
          const reply = JSON.parse(line);
          if (reply.id !== request.id) continue;
          const current = boundSocket(peer);
          if (reply.error === undefined && Array.isArray(reply.result?.repos) && Number.isFinite(reply.result.uptime)
            && current?.device === request.socket.device && current.inode === request.socket.inode) {
            observed = { requestId: request.id, releaseId: peer.releaseId, instanceId: peer.instanceId, socket: current };
            replyReceived.abort();
          }
          undo();
          return;
        } catch {
          // A malformed frame is never evidence. Leave the application's listener in control.
        }
      }
    };
    socket.write = function (this: Socket, chunk: unknown, ...options: unknown[]): boolean {
      if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
        try {
          const frame = JSON.parse(chunk.toString());
          const current = frame.method === 'daemon.status' && boundSocket(peer);
          if (current && Number.isSafeInteger(frame.id)) request = { id: frame.id, socket: current };
        } catch {
          // Other writes still pass through unchanged.
        }
      }
      return Reflect.apply(write, this, [chunk, ...options]) as boolean;
    };
    socket.on('data', receive);
    socket.once('close', undo);
    detach.add(undo);
    return result;
  } as typeof connect;

  const deadline = performance.now() + timeoutMs;
  const noReply = () => new Error(`VS Code Detailed Status received no daemon.status reply from ${peer.releaseId} (${peer.instanceId}) within ${timeoutMs} ms`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const expired = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(noReply()), timeoutMs); });
    while (!observed && performance.now() < deadline) {
      await Promise.race([Promise.resolve().then(invoke), expired]);
      // Reopening the panel renders it again. Give the webview time to make
      // its first request, and wake up as soon as the matching reply arrives.
      const waitMs = Math.min(4_000, Math.max(0, deadline - performance.now()));
      await delay(waitMs, undefined, { signal: replyReceived.signal }).catch((error: unknown) => {
        if (!observed) throw error;
      });
    }
    if (!observed || performance.now() >= deadline) throw noReply();
    return observed;
  } finally {
    clearTimeout(timer);
    Socket.prototype.connect = connect;
    for (const undo of detach) undo();
  }
}
