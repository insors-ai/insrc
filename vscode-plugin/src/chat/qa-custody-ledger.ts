import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/** Every row of the custody ledger, only when it still hashes to the staged receipt's `ledgerHash`.
 * The one hash check shared by recovery listing, recovery reads and the retained chat history. */
export function readQaVerifiedLedger(db: DatabaseSync, ledgerHash: string): Record<string, unknown>[] {
  const rows = db.prepare('SELECT * FROM qa_import_items ORDER BY key').all();
  if (createHash('sha256').update(JSON.stringify(rows)).digest('hex') !== ledgerHash) throw Error('Staged custody ledger changed');
  return rows;
}
