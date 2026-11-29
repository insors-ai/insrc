import { setGraphStorePath, withWriteTxn } from '../../../db/graph/store.js';
import { writeFileSync } from 'node:fs';

setGraphStorePath(process.argv[2]!);
await withWriteTxn(s => {
  s.scratchpadListRow.removeSync('saved.md');
  s.scratchpadListMeta.putSync('state', { partial: true });
  writeFileSync(process.argv[3]!, 'inside uncommitted transaction');
  process.kill(process.pid, 'SIGKILL');
});
