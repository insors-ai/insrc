/**
 * The plugin bundle's stand-in for `src/shared/logger.ts` (ISSUE-670aff3e6e1fc476).
 *
 * esbuild.mjs substitutes this module for the shared logger in the Node bundles.
 * The real logger starts pino worker-thread transports (`pino-pretty`,
 * `pino-roll`) that are resolved from disk at run time; the packaged extension
 * has no node_modules, so loading it threw and the extension never activated.
 * This one keeps the same exports, runs pino in-process, and sends warnings and
 * errors to the extension host log.
 */
import pino from 'pino';

import type { LogMode } from '../../src/shared/logger.js';

export type { LogMode };

let _mode: LogMode = 'cli';

export function setLogMode(mode: LogMode): void {
  _mode = mode;
}

export function getLogMode(): LogMode {
  return _mode;
}

const root = pino({ level: 'warn' }, { write: (line: string) => console.warn(line.trimEnd()) });
const children = new Map<string, pino.Logger>();

export function getLogger(module: string): pino.Logger {
  let child = children.get(module);
  if (child) return child;
  child = root.child({ module });
  children.set(module, child);
  return child;
}

export function toLogFn(logger: pino.Logger): (msg: string) => void {
  return (msg: string) => logger.info(msg);
}
