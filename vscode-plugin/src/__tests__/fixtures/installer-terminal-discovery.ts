import { open } from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';
import { setTimeout as delay } from 'node:timers/promises';

export const installerDiscoveryTimeoutMs = 30_000;

const notificationEvents = /\[Ext → Win\][^\n]*?(\d+) - receiveRequest MainThreadMessageService\.\$showMessage\(([^\n]*)|\[Win → Ext\][^\n]*?(\d+) - reply:/g;

export interface InstallerOfferDispatch {
  signal: AbortSignal;
  beforeDispatch: () => void;
  expiresAt: number;
}

export async function awaitInstallerDiscoveryStep<T>(label: string, run: (signal: AbortSignal) => PromiseLike<T>, timeoutMs = installerDiscoveryTimeoutMs): Promise<T> {
  const deadline = performance.now() + timeoutMs;
  const controller = new AbortController();
  const expired = () => new Error(`VS Code installer ${label} exceeded ${timeoutMs} ms`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(expired()), timeoutMs); });
  try {
    const result = await Promise.race([Promise.resolve().then(() => run(controller.signal)), timeout]);
    if (performance.now() >= deadline) throw expired();
    return result;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/** Read the isolated editor's appended log, including a startup offer shown before the command. */
export function observeVSCodeUpgradeOffer(path: string, previous: string, candidate: string) {
  const prompt = `Open the installer terminal to upgrade insrc from ${previous} to ${candidate}?`;
  const pending = new Map<string, boolean>();
  const decoder = new StringDecoder('utf8');
  let position = 0;
  let partial = '';
  const buffer = Buffer.alloc(512 * 1024);
  return async (): Promise<boolean> => {
    const log = await open(path, 'r');
    try {
      const { size } = await log.stat();
      const { bytesRead } = await log.read(buffer, { position });
      position += bytesRead;
      const text = partial + decoder.write(buffer.subarray(0, bytesRead));
      const lastNewline = text.lastIndexOf('\n');
      partial = text.slice(lastNewline + 1).slice(-4096);
      const complete = text.slice(0, lastNewline + 1);
      for (const [, requestId, message, replyId] of complete.matchAll(notificationEvents)) {
        if (requestId !== undefined && message !== undefined) pending.set(requestId, message.includes(prompt));
        if (replyId !== undefined) pending.delete(replyId);
      }
      return position >= size && [...pending.values()].includes(true);
    } finally {
      await log.close();
    }
  };
}

export async function findInstallerTerminal<T>({ phase, invoke, find, requested, offer, timeoutMs = installerDiscoveryTimeoutMs, now = () => performance.now() }: {
  phase: 'install' | 'upgrade';
  invoke: () => PromiseLike<unknown>;
  find: () => T | undefined;
  requested?: () => boolean;
  offer?: { appeared: () => Promise<boolean>; showList?: () => PromiseLike<unknown>; accept: (dispatch: InstallerOfferDispatch) => PromiseLike<unknown> };
  timeoutMs?: number;
  now?: () => number;
}): Promise<T> {
  const controller = new AbortController();
  const label = `VS Code ${phase}`;
  let stage = offer ? 'the exact upgrade offer' : 'the installer command';
  const deadline = now() + timeoutMs;
  const expired = () => new Error(`${label} timed out after ${timeoutMs} ms waiting for ${stage}`);
  const checkDeadline = () => { if (now() >= deadline) throw expired(); };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(expired()), timeoutMs);
  });
  function terminalWithinDeadline(): T | undefined {
    const terminal = find();
    checkDeadline();
    return terminal;
  }
  async function observeTerminal(): Promise<T> {
    while (true) {
      const terminal = terminalWithinDeadline();
      if (terminal !== undefined) return terminal;
      if (requested?.()) stage = 'the native installer terminal to acknowledge opening';
      await delay(100, undefined, { signal: controller.signal });
    }
  }
  const acknowledged = observeTerminal();
  const action = (async () => {
    checkDeadline();
    try {
      await invoke();
    } catch (cause) {
      throw new Error(`${label} command failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    }
    const terminal = terminalWithinDeadline();
    if (terminal !== undefined) return terminal;
    if (!requested?.()) throw new Error(`${label} command completed without opening an installer terminal`);
    stage = 'the native installer terminal to acknowledge opening';
    return acknowledged;
  })();
  async function acceptWhenOffered(discovery: NonNullable<typeof offer>): Promise<T> {
    const { signal } = controller;
    const readOffer = () => discovery.appeared().catch((cause: unknown) => {
      throw new Error(`${label} could not discover the exact upgrade offer: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    });
    while (true) {
      const terminal = terminalWithinDeadline();
      if (terminal !== undefined) return terminal;
      if (requested?.()) return acknowledged;
      const appeared = await readOffer();
      if (!appeared) {
        checkDeadline();
        await delay(100, undefined, { signal });
        continue;
      }
      const opened = terminalWithinDeadline();
      if (opened !== undefined) return opened;
      signal.throwIfAborted();
      if (stage === 'the exact upgrade offer') stage = 'acceptance of the upgrade offer';
      if (discovery.showList) {
        await discovery.showList().then(undefined, (cause: unknown) => {
          throw new Error(`${label} could not show the notification list: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        });
        checkDeadline();
        if (!await readOffer()) {
          checkDeadline();
          await delay(100, undefined, { signal });
          continue;
        }
        const alreadyOpened = terminalWithinDeadline();
        if (alreadyOpened !== undefined) return alreadyOpened;
        signal.throwIfAborted();
      }
      try {
        const clicked = await discovery.accept({
          signal, expiresAt: performance.timeOrigin + deadline,
          beforeDispatch: () => { checkDeadline(); signal.throwIfAborted(); },
        });
        if (clicked !== false) stage = 'an installer terminal after the upgrade notification action ran';
      } catch (cause) {
        throw new Error(`${label} offer interaction failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      }
      checkDeadline();
      await delay(1_000, undefined, { signal });
    }
  }
  try {
    return await Promise.race([timeout, action, acknowledged, ...(offer ? [acceptWhenOffered(offer)] : [])]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
