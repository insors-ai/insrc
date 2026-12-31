import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/** Rows read at a time; the same page size the recovery listing uses. */
export const QA_LEDGER_PAGE = 256;

/** Every row of the custody ledger, read in pages of 256, only when it still hashes to the staged
 * receipt's `ledgerHash`. The one hash check shared by recovery listing, recovery reads and the
 * retained chat history. */
export function readQaVerifiedLedger(db: DatabaseSync, ledgerHash: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [], page = db.prepare('SELECT * FROM qa_import_items ORDER BY key LIMIT ? OFFSET ?');
  for (let offset = 0; ; offset += QA_LEDGER_PAGE) {
    const next = page.all(QA_LEDGER_PAGE, offset);
    rows.push(...next);
    if (next.length < QA_LEDGER_PAGE) break;
  }
  if (createHash('sha256').update(JSON.stringify(rows)).digest('hex') !== ledgerHash) throw Error('Staged custody ledger changed');
  return rows;
}
