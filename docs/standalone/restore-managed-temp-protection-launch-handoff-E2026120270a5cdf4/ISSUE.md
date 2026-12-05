<!-- insrc:artifact ISSUE-70a5cdf485d5d5d1 -->

# Restore managed temp protection, launch handoff, and crash recovery

## Reproduction

In an isolated authority, allocate and release an entry, claim it for cleanup, omit the claims field from a copy of the registry, then reopen and observe another granted claim. Omitting the launches field allows release despite an unsettled reservation. Following the exposed MCP prepare-launch sequence leaves no supported way for the host to consume and settle the reservation. The restart fixtures only settle after handing off the ID through stdout or reading the private registry. The real default readiness probe returned failed for the existing group-writable /tmp/.insrc. A synthetic new boot left the prior inactivity anchor unusable. Incomplete metadata in one scope also breaks the full catalog enumeration.

## Root cause

Registry parsing defaults omitted protection fields to empty. Launch preparation binds the reservation to the IPC peer, while the local launcher authenticates as itself and reserves again. Recovery methods require IDs obtained after the durable write and cleanup settlement checks the original location without corroborating quarantine evidence. Storage preflight checks parent mode and returns ready based on storage access alone. Inactivity refresh only considers active entries, and catalog enumeration throws at the first malformed scope.

## Fix intent

Preserve protection when metadata is incomplete. Make authenticated supervised launch preparation usable through a supported host flow and validate drain or never-started proof during restart recovery. Recover stranded cleanup claims and retain the fence until original and quarantine outcomes are verified. Qualify upgrades of existing temp parents while preserving log and evidence access. Make readiness reflect the intended operation, establish a conservative fresh retention interval after reboot, and keep healthy scopes discoverable when another scope is incomplete. The BUILD presentation mismatch is a separate workflow concern.

## Citations

- **[[c1]]** `doc` `/tmp/.insrc/story-1-critical-self-review-05067746c91deddd.md`
- **[[c2]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md:12-18`
- **[[c3]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/PLAN.md:50-56`
- **[[c4]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md:12-14`
- **[[c5]]** `code` `src/daemon/managed-temp-rpc.ts:29-54`
- **[[c6]]** `code` `src/shared/managed-temp-launch.ts:64-103`
- **[[c7]]** `code` `src/shared/managed-temp-ownership.ts:671-812`
