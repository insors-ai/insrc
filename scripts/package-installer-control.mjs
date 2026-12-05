/** Export the staged native addon only while its exact evidence and writer are live. */
import { constants, copyFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assertPromotionEvidence } from './installer-promotion-evidence.mjs';

export function packageControlBinding({ source, destination, inventory, proof, run }) {
  assertPromotionEvidence(run, inventory, proof);
  const original = readFileSync(source);
  const expected = inventory.artifacts.nativeBinding;
  if (original.length !== expected.bytes || createHash('sha256').update(original).digest('hex') !== expected.sha256) {
    throw new Error('Native control differs from the verified qualification');
  }
  copyFileSync(source, destination, constants.COPYFILE_EXCL);
}
