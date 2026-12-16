import { setTimeout as delay } from 'node:timers/promises';

export const installerDiscoveryTimeoutMs = 30_000;

export async function findInstallerTerminal<T>({ phase, invoke, find, acceptOffer, timeoutMs = installerDiscoveryTimeoutMs }: {
  phase: 'install' | 'upgrade';
  invoke: () => PromiseLike<unknown>;
  find: () => T | undefined;
  acceptOffer?: (signal: AbortSignal) => Promise<void>;
  timeoutMs?: number;
}): Promise<T> {
  const controller = new AbortController();
  const label = `VS Code ${phase}`;
  let interactingWithOffer = false;
  let offerActionSent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const stage = offerActionSent ? 'an installer terminal after the upgrade notification action ran'
        : interactingWithOffer ? 'the upgrade offer interaction' : 'the installer command';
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
  async function acceptUntilOpened(accept: NonNullable<typeof acceptOffer>): Promise<T> {
    while (!controller.signal.aborted && find() === undefined) {
      interactingWithOffer = true;
      try {
        await accept(controller.signal);
        offerActionSent = true;
      } catch (cause) {
        throw new Error(`${label} offer interaction failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      } finally {
        interactingWithOffer = false;
      }
      await delay(1_000, undefined, { signal: controller.signal });
    }
    return action;
  }
  try {
    return await Promise.race([timeout, action, ...(acceptOffer ? [acceptUntilOpened(acceptOffer)] : [])]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
