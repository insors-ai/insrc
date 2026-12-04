// Keep draining the installed manager after the IDE stops observing it.
import { spawn } from 'node:child_process';
import { closeSync, openSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [directory, byteLimit, ...managerArgs] = process.argv.slice(1);
const limit = Number(byteLimit);
const stdout = openSync(join(directory, 'stdout'), 'r+');
const stderr = openSync(join(directory, 'stderr'), 'r+');
let failed = false;

function capture(stream, file) {
  let remaining = limit;
  stream.on('data', chunk => {
    const kept = chunk.subarray(0, remaining);
    remaining -= kept.length;
    if (kept.length !== chunk.length) failed = true;
    try {
      if (kept.length) writeFileSync(file, kept);
    } catch {
      failed = true;
      remaining = 0;
    }
  });
  stream.on('error', () => { failed = true; });
}

const manager = spawn(process.execPath, managerArgs, { stdio: ['inherit', 'pipe', 'pipe'] });
capture(manager.stdout, stdout);
capture(manager.stderr, stderr);
manager.on('error', () => { failed = true; });
manager.on('close', code => {
  closeSync(stdout);
  closeSync(stderr);
  // A retired spool is safe to reap only after the manager's streams close.
  writeFileSync(join(directory, 'retired'), '', { flag: 'wx', mode: 0o600 });
  process.exitCode = failed ? 1 : (code ?? 1);
});
