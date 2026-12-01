/** Current-document hidden intervals shared by guard and the later day view.
 * No persisted preferences or transaction metadata grants any source privilege. */
import type { ScratchDatedProjectionState } from './scratch-dated-projection.js';
export class ScratchDatedHiddenRanges {
  private projection: ScratchDatedProjectionState | undefined;
  private values: readonly { readonly from: number; readonly to: number }[] = [];
  get ranges(): readonly { readonly from: number; readonly to: number }[] { return this.values; }
  update(value: ScratchDatedProjectionState): void { this.projection = value; this.values = []; }
  hide(day: string): boolean {
    const shape = this.projection?.shape;
    if (shape?.kind !== 'dated') return false;
    const group = shape.days.find(group => group.day === day);
    if (!group) return false;
    this.values = [...this.values.filter(range => range.from !== group.headerTo), { from: group.headerTo, to: group.to }]; return true;
  }
  show(day: string): void {
    const shape = this.projection?.shape;
    if (shape?.kind !== 'dated') return;
    const group = shape.days.find(group => group.day === day);
    if (group) this.values = this.values.filter(range => range.from !== group.headerTo);
  }
}
