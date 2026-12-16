import { open } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export const installerDiscoveryTimeoutMs = 30_000;

const notificationRequest = 'MainThreadMessageService.$showMessage(';

export function hasVSCodeUpgradeOffer(log: string, previous: string, candidate: string): boolean {
  const prompt = `Open the installer terminal to upgrade insrc from ${previous} to ${candidate}?`;
  const latest = log.lastIndexOf(notificationRequest);
  return latest >= 0 && log.slice(latest).split('\n', 1)[0]?.includes(prompt) === true;
}

/** Read the isolated editor's appended log, including a startup offer shown before the command. */
export function observeVSCodeUpgradeOffer(path: string, previous: string, candidate: string) {
  let position = 0;
  let partial = '';
  let latestIsOffer = false;
  const buffer = Buffer.alloc(512 * 1024);
  return async (): Promise<boolean> => {
    const log = await open(path, 'r');
    try {
      const { size } = await log.stat();
      const { bytesRead } = await log.read(buffer, { position });
      position += bytesRead;
      const text = partial + buffer.toString('utf8', 0, bytesRead);
      const lastNewline = text.lastIndexOf('\n');
      partial = text.slice(lastNewline + 1).slice(-4096);
      const complete = text.slice(0, lastNewline + 1);
      if (complete.includes(notificationRequest)) latestIsOffer = hasVSCodeUpgradeOffer(complete, previous, candidate);
      return position >= size && latestIsOffer;
    } finally {
      await log.close();
    }
  };
}

export async function findInstallerTerminal<T>({ phase, invoke, find, offer, timeoutMs = installerDiscoveryTimeoutMs, now = () => performance.now() }: {
  phase: 'install' | 'upgrade';
  invoke: () => PromiseLike<unknown>;
  find: () => T | undefined;
  offer?: { appeared: () => Promise<boolean>; accept: () => PromiseLike<unknown> };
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
  const action = (async () => {
    try {
      await invoke();
    } catch (cause) {
      throw new Error(`${label} command failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    }
    const terminal = terminalWithinDeadline();
    if (terminal === undefined) throw new Error(`${label} command completed without opening an installer terminal`);
    return terminal;
  })();
  async function observeTerminal(): Promise<T> {
    while (true) {
      const terminal = terminalWithinDeadline();
      if (terminal !== undefined) return terminal;
      await delay(100, undefined, { signal: controller.signal });
    }
  }
  async function acceptWhenOffered(discovery: NonNullable<typeof offer>): Promise<T> {
    const { signal } = controller;
    while (true) {
      const terminal = terminalWithinDeadline();
      if (terminal !== undefined) return terminal;
      const appeared = await discovery.appeared().catch((cause: unknown) => {
        throw new Error(`${label} could not discover the exact upgrade offer: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      });
      if (!appeared) {
        checkDeadline();
        await delay(100, undefined, { signal });
        continue;
      }
      if (stage === 'the exact upgrade offer') stage = 'acceptance of the upgrade offer';
      const opened = terminalWithinDeadline();
      if (opened !== undefined) return opened;
      signal.throwIfAborted();
      try {
        await discovery.accept();
        stage = 'an installer terminal after the upgrade notification action ran';
      } catch (cause) {
        throw new Error(`${label} offer interaction failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      }
      checkDeadline();
      await delay(1_000, undefined, { signal });
    }
  }
  try {
    return await Promise.race([timeout, action, observeTerminal(), ...(offer ? [acceptWhenOffered(offer)] : [])]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
