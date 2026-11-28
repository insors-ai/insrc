/** Private operation identity/liveness. No application or runtime IO. */
import type { InstallationLocation } from './contracts.js';
import { InstallerError } from './contracts.js';
import { assertToken } from './location.js';
import { parseInstaller } from './schemas.js';

declare const operationBrand: unique symbol;
export interface IntegrityOperation { readonly [operationBrand]: true }
interface Operation {
  home: string; installationId: string; operationId: string; assertCurrent(): void;
  signals: Set<AbortSignal>; failed: boolean;
}
const operations = new WeakMap<IntegrityOperation, Operation>();

export function createIntegrityOperation(location: InstallationLocation, operationId: string, assertCurrent: () => void, signal?: AbortSignal): IntegrityOperation {
  const checked = parseInstaller('location', location); assertToken(operationId); signal?.throwIfAborted(); assertCurrent();
  const operation = Object.freeze({}) as IntegrityOperation;
  operations.set(operation, { home: checked.home, installationId: checked.installationId, operationId, assertCurrent, signals: new Set(signal ? [signal] : []), failed: false });
  return operation;
}
export function invalidateIntegrityOperation(operation?: IntegrityOperation): void {
  const state = operation && operations.get(operation); if (state) state.failed = true;
}
/** A boolean lookup grants no authority to a reconstructed token. Every cache
 * consumer must check it before returning its original process-local result. */
export function assertIntegrityOperationCurrent(operation: IntegrityOperation | undefined, location: InstallationLocation, operationId?: string): boolean {
  const state = operation && operations.get(operation);
  if (!state) return false;
  if (state.failed || state.home !== location.home || state.installationId !== location.installationId || (operationId !== undefined && state.operationId !== operationId)) {
    invalidateIntegrityOperation(operation); throw new InstallerError('candidate-conflict', 'Verification operation is failed or belongs to another installation/operation');
  }
  try { for (const signal of state.signals) signal.throwIfAborted(); state.assertCurrent(); }
  catch (cause) { invalidateIntegrityOperation(operation); throw cause; }
  return true;
}
export function integrityOperationSignals(operation: IntegrityOperation | undefined, location: InstallationLocation): readonly AbortSignal[] {
  if (!assertIntegrityOperationCurrent(operation, location)) return [];
  const state = operation && operations.get(operation); return state ? [...state.signals] : [];
}
/** Producer cancellation joins the operation; verification deadlines do not. */
export function bindIntegritySignal(operation: IntegrityOperation | undefined, location: InstallationLocation, signal?: AbortSignal): void {
  if (assertIntegrityOperationCurrent(operation, location) && signal) { const state = operation && operations.get(operation); state?.signals.add(signal); }
  assertIntegrityOperationCurrent(operation, location);
}
