/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { AsyncLocalStorage } from 'node:async_hooks';
/** Internal composition only. The callback is installed by a genuine retained
 * entry lease and rechecks its private membership before exposing bound paths.
 * Kept separate so pre-application floor locks never import application paths
 * through an entry-admission initialization cycle. */
export const wslEntryPathContext = new AsyncLocalStorage<() => { stateRoot: string; qualification: boolean }>();
