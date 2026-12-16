import { open } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export const installerDiscoveryTimeoutMs = 30_000;

export function hasVSCodeUpgradeOffer(log: string, previous: string, candidate: string): boolean {
  const prompt = `Open the installer terminal to upgrade insrc from ${previous} to ${candidate}?`;
  return log.split('\n').some(line => line.includes('MainThreadMessageService.$showMessage(') && line.includes(prompt));
}

/** Read the isolated editor's appended log, including a startup offer shown before the command. */
export function observeVSCodeUpgradeOffer(path: string, previous: string, candidate: string) {
  let position = 0;
  let partial = '';
  const buffer = Buffer.alloc(512 * 1024);
  return async (): Promise<boolean> => {
    const log = await open(path, 'r');
    try {
      const { bytesRead } = await log.read(buffer, { position });
      position += bytesRead;
      const text = partial + buffer.toString('utf8', 0, bytesRead);
      const lastNewline = text.lastIndexOf('\n');
      partial = text.slice(lastNewline + 1).slice(-4096);
      return hasVSCodeUpgradeOffer(text.slice(0, lastNewline + 1), previous, candidate);
    } finally {
      await log.close();
    }
  };
}

export async function findInstallerTerminal<T>({ phase, invoke, find, offer, timeoutMs = installerDiscoveryTimeoutMs }: {
  phase: 'install' | 'upgrade';
  invoke: () => PromiseLike<unknown>;
  find: () => T | undefined;
  offer?: { appeared: () => Promise<boolean>; accept: (signal: AbortSignal) => Promise<void> };
  timeoutMs?: number;
}): Promise<T> {
  const controller = new AbortController();
  const label = `VS Code ${phase}`;
  let stage = offer ? 'the exact upgrade offer' : 'the installer command';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs} ms waiting for ${stage}`));
    }, timeoutMs);
  });
  const action = (async () => {
    try {
      await invoke();
    } catch (cause) {
      throw new Error(`${label} command failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    }
    const terminal = find();
    if (terminal === undefined) throw new Error(`${label} command completed without opening an installer terminal`);
    return terminal;
  })();
  async function acceptWhenOffered(discovery: NonNullable<typeof offer>): Promise<T> {
    const { signal } = controller;
    while (!await discovery.appeared()) {
      await delay(100, undefined, { signal });
    }
    signal.throwIfAborted();
    stage = 'acceptance of the upgrade offer';
    while (find() === undefined) {
      signal.throwIfAborted();
      try {
        await discovery.accept(signal);
      } catch (cause) {
        throw new Error(`${label} offer interaction failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      }
      stage = 'an installer terminal after the upgrade notification action ran';
      await delay(1_000, undefined, { signal });
    }
    return action;
  }
  try {
    return await Promise.race([timeout, action, ...(offer ? [acceptWhenOffered(offer)] : [])]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
