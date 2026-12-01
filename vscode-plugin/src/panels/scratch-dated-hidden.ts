/** Current-document hidden intervals shared by guard and the later day view.
 * No persisted preferences or transaction metadata grants any source privilege. */
import type { ScratchDatedProjectionState } from './scratch-dated-projection.js';
export class ScratchDatedHiddenRanges {
  private projection: ScratchDatedProjectionState | undefined;
  private values: readonly { readonly from: number; readonly to: number }[] = [];
  get ranges(): readonly { readonly from: number; readonly to: number }[] { return this.values; }
  update(value: ScratchDatedProjectionState): void { this.projection = value; this.values = []; }
  replace(keys: ReadonlySet<string>): void {
    const shape = this.projection?.shape;
    if (!shape || shape.kind === 'invalid') { this.values = []; return; }
    const ranges: { from: number; to: number }[] = [];
    if (shape.kind === 'dated') for (const day of shape.days) if (keys.has(day.day)) ranges.push({ from: day.headerTo, to: day.to });
    if (shape.undated && keys.has('Undated')) ranges.push({ from: shape.undated.headerTo, to: shape.undated.to });
    this.values = ranges;
  }
  hide(day: string): boolean {
    const shape = this.projection?.shape;
    if (shape?.kind !== 'dated') return false;
    const group = shape.days.find(group => group.day === day);
    if (!group) return false;
    this.values = [...this.values.filter(range => range.from !== group.headerTo), { from: group.headerTo, to: group.to }]; return true;
  }
  show(day: string): void {
    const shape = this.projection?.shape;
    if (!shape || shape.kind === 'invalid') return;
    const group = day === 'Undated' ? shape.undated : shape.kind === 'dated' ? shape.days.find(group => group.day === day) : undefined;
    if (group) this.values = this.values.filter(range => range.from !== group.headerTo);
  }
}
