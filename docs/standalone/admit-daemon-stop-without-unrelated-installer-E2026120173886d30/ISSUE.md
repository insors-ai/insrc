<!-- insrc:artifact ISSUE-73886d308520c2b9 -->

# Admit daemon stop without unrelated installer peers

## Reproduction

On an installed controller state, request stop with the real lifecycle capability available but without the future migration runner or dependency probe. The request fails capability-unavailable before it can contact the daemon. The same happens when recovering a recorded stop using its original intent. Expected behavior is for the stop to rely only on lifecycle observation, shutdown and confirmed exit. [[c1]] [[c2]]

## Root cause

The manager identifies stop from the validated request or original stored intent but still calls its unconditional peer check. That check demands dependency, activation and migration methods before entering the branch that calls only lifecycle stop methods. [[c1]] [[c2]]

## Fix intent

Apply the existing required-capability checks to what stop and stop recovery actually use. Preserve lifecycle admission, prior stop intent and confirmed completion, and preserve the existing checks for other actions. Add focused regression cases for successful stop and recovery with just the stop lifecycle methods and for rejection when those methods are incomplete. This is the owner prerequisite required by S4 before production peer composition. [[c1]] [[c2]] [[c3]]

## Citations

- **[[c1]]** `code` `src/installer/manager.ts:134-139` — "Dependency, lifecycle/readiness and migration capabilities are required"
- **[[c2]]** `code` `src/installer/manager.ts:458-484`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/LLD.md#38-production-composition-and-owned-prerequisites`
