/** Reuse the required S004 browser/timing cases on a published migration. */
process.env['INSRC_QA_ROLLOUT_BROWSER']='1';
process.env['INSRC_QA_T24_EVIDENCE_DIR']??='docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T16';
await import('./qa-recovery-performance.test.js');
