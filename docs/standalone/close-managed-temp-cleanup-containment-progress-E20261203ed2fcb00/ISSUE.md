<!-- insrc:artifact ISSUE-ed2fcb00f4ba0ee8 -->

# Close managed temp cleanup containment and progress gaps

## Reproduction

A released registered cache containing 256 files returns a bounded scan and never becomes a removal candidate. Running two full sweeps over an unchanged scope list starts both sweeps at the same scope; a scope with more than 4,096 top-level entries can repeatedly miss its suffix. Inspect the control directory after successive successful removals to find retained recovery records. Code inspection also shows that a directory moved during native traversal can still be modified through its open descriptor. The namespace finding has not been reproduced with a destructive test. [[c1]] [[c2]] [[c3]]

## Root cause

The S2 worker handles bounded scans only for unregistered candidates, saves the last scope of a complete rotation as the next cursor, and has no top-level continuation. The claim transaction retires its authority record after settlement, while the native cleanup layer leaves the claim's recovery files in place. The native containment check is tied to path resolution and does not establish that a held directory remains in the managed tree when unlink runs. [[c1]] [[c2]] [[c3]] [[c4]]

## Fix intent

Keep destructive operations inside a proven managed namespace throughout mutation. Give large registered entries bounded cleanup under their original authority fence, and persist fair progress across projects and top-level entries. Bound and reconcile completed recovery metadata without weakening any unresolved claim or receipt verification. Cover namespace changes, restart, lease and pin protection, mount isolation, and large registered cache reclamation with targeted regression tests. [[c1]] [[c3]] [[c4]]

## Citations

- **[[c1]]** `code` `src/daemon/managed-temp-sweep.ts`
- **[[c2]]** `code` `src/daemon/managed-temp-stability.ts`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#7-error-paths`
- **[[c4]]** `code` `src/shared/managed-temp-ownership.ts:805`
