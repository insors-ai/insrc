/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { AsyncLocalStorage } from 'node:async_hooks';
/** Internal composition only. The callback is installed by a genuine retained
 * entry lease and rechecks its private membership before exposing bound paths.
 * Kept separate so pre-application floor locks never import application paths
 * through an entry-admission initialization cycle. */
export const wslEntryPathContext = new AsyncLocalStorage<() => { stateRoot: string; qualification: boolean }>();
type PathOwner = () => { stateRoot: string; qualification: boolean };
let applicationOwner: PathOwner | undefined;
/** A process/thread entry supplies a genuine lease-checking callback. This
 * fallback also covers ports created by Node before the entry's async scope. */
export function currentWslEntryPathOwner(): PathOwner | undefined {
 return wslEntryPathContext.getStore() ?? applicationOwner;
}
export function installWslApplicationPathOwner(owner: PathOwner): () => void {
 if (applicationOwner) throw new Error('WSL application entry already installed');
 applicationOwner = owner;
 return () => { if (applicationOwner !== owner) throw new Error('WSL application path owner changed'); applicationOwner = undefined; };
}
