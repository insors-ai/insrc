/** Targeted recovery intent. No browser message carries host/process authority. */
import type { QaRecoveryControl } from '../../../src/shared/chat-qa.js';
import type { QaViewTarget } from './qa-widget-protocol.js';

export interface QaRecoveryView {
  readonly status: 'available' | 'checking' | 'stopping' | 'saving' | 'failed';
  readonly actions: readonly QaRecoveryControl[];
  readonly message: string;
  readonly recoveryId?: string | undefined;
}
export interface QaRecoverAction {
  readonly type: 'qa-recover'; readonly target: QaViewTarget; readonly expectedRevision: number;
  readonly recoveryId: string; readonly action: QaRecoveryControl;
  readonly resolutionId?: string | undefined; readonly expectedAttemptId?: string | undefined;
}
export interface QaRecoveryStateMessage {
  readonly type: 'qa-recovery-state'; readonly target: QaViewTarget;
  readonly expectedRevision: number; readonly recovery: QaRecoveryView;
}
