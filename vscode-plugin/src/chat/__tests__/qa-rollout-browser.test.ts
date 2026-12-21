/** Required migration interactions in the real browser/native fixture. */
import {randomUUID} from 'node:crypto';
process.env['INSRC_QA_ROLLOUT_BROWSER']='1';
process.env['INSRC_QA_MIGRATION_EVIDENCE_DIR']??='docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T16/migration-'+randomUUID();
await import('./qa-migration-browser.test.js');
