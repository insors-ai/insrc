/** sc1 identity is independent of the active workspace. S007 owns persisted
 * associations and must preserve these identities when moving legacy notes. */
export interface ScratchpadRef {
  readonly repo: string;
  readonly stableId: string;
}

export const HOME_SCRATCHPAD_SCOPE = 'insrc:scratchpads:home';

/** The existing ScratchStore basename grammar, with the wire/filesystem bound. */
export function isScratchpadId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(value);
}
