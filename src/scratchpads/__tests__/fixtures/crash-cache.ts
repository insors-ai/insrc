import { setGraphStorePath, withWriteTxn } from '../../../db/graph/store.js';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PATHS } from '../../../shared/paths.js';
import { join } from 'node:path';

assert.equal(process.env['HOME'], process.argv[4]);
assert.equal(PATHS.insrc, join(process.argv[4]!, '.insrc'));
setGraphStorePath(process.argv[2]!);
await withWriteTxn(s => {
  s.scratchpadListRow.removeSync('saved.md');
  s.scratchpadListMeta.putSync('state', { partial: true });
  writeFileSync(process.argv[3]!, 'inside uncommitted transaction');
  process.kill(process.pid, 'SIGKILL');
});
