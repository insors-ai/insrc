/** Additive structured errors for versioned RPCs; legacy methods keep strings. */
export interface SerializedIpcError { readonly code: string; readonly message: string }
export class StructuredIpcError extends Error {
  readonly detail: SerializedIpcError;
  constructor(detail: SerializedIpcError) {
    super(detail.message); this.name = 'StructuredIpcError';
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(detail.code) || new TextEncoder().encode(detail.message).byteLength > 1024) throw new Error('Invalid structured IPC error');
    this.detail = Object.freeze({ code: detail.code, message: detail.message });
  }
}
