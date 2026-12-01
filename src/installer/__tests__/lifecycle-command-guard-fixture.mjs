import childProcess from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function guardLifecycleCommands(home, forkEntry, runtime) {
  const originalKill = process.kill;
  const external = ['exec', 'execFile', 'execSync', 'execFileSync', 'spawn', 'spawnSync'];
  const originalCommands = Object.fromEntries([...external, 'fork'].map(command => [command, childProcess[command]]));
  function reject(command) {
    appendFileSync(join(home, 'fixture-forbidden-lifecycle-command'), command + '\n');
    throw new Error('Forbidden lifecycle process command: ' + command);
  }
  process.kill = () => reject('process.kill');
  for (const command of external) childProcess[command] = () => reject(command);
  childProcess.fork = (entry, args, options) => {
    if (entry !== forkEntry || options?.execPath !== runtime) reject('foreign fork');
    return originalCommands.fork(entry, args, options);
  };
  syncBuiltinESMExports();
  return () => {
    process.kill = originalKill;
    Object.assign(childProcess, originalCommands);
    syncBuiltinESMExports();
  };
}

export function guardInstalledLifecycleCommands() {
  guardLifecycleCommands(process.env.INSRC_HOME, fileURLToPath(new URL('../daemon/index.js', import.meta.url)), process.execPath);
}
