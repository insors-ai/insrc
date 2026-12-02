<!-- insrc:artifact SPEC-bae722a7aad2cdcb -->

# Spec: Keep insrc temporary work project-scoped and reclaim eligible data before it fills the temp volume.

**Category:** requirements

## Intent

Keep insrc temporary work project-scoped and reclaim eligible data before it fills the temp volume. Use `<OS temp>/.insrc/temp/<project>`, where `<project>` is the hash of the full canonical checkout path. Expose the same hash function through MCP so agents and the daemon resolve one project key. Move all insrc-controlled producers into managed storage, including daemon work, agents, child processes and VS Code test profiles.

Put explicit instructions in the shared steering agents receive. Before creating temp files, resolve the managed path through MCP, register the work directory with its process identity and a renewable lease, classify scratch, caches and evidence, and direct subprocess temp files there. At completion, release the lease and retain or pin evidence that must survive cleanup. Verify distribution through daemon refresh and packaged host setup. [[c1]]

Run daemon maintenance hourly by default with a configurable interval. In normal mode at or below 85% usage of the filesystem backing the managed root, clean only registered entries whose owners are confirmed inactive and whose retention has expired. Configurable defaults are one hour for scratch, one day for caches and seven days for evidence. Above 85%, pressure mode additionally permits deletion of unregistered entries inside the managed project tree after one day unchanged. Both modes protect live work, registered entries with uncertain ownership and pinned evidence. Alert if usage remains above 85% after the sweep. [[c1]]

## Scope boundary

The initial rollout covers insrc-controlled producers and cleanup within the managed project tree. Existing unmanaged temp files and paths outside the managed root are excluded. The two modes have the eligibility rules specified in the intent. The alert for persistent pressure leaves the configured schedule, registered retention and job admission in effect. [[c1]]

## Non-goals

- Deleting existing temporary data during this brainstorm.
- Automatically changing cleanup behavior in response to disk pressure.
- Managing temporary data produced outside insrc's control.
- Deleting data outside the managed temporary-storage root.
- Persistent registered project ID
- Repository identity shared across checkouts
- Process identity only
- Age and inactivity only
- One retention window for everything
- Producer-defined retention
- Registered and explicitly eligible
- Require confirmation for every cleanup
- Accelerate safe cleanup, then restrict new work
- Shorten inactive scratch and cache retention
- Scratch 1 day; caches 7 days; evidence 30 days
- Scratch 7 days; caches 30 days; evidence 90 days
- Daemon and agents first
- Largest producers first
- 7 days
- 1 hour
- Every 15 minutes
- Every day

## Decisions

- **Canonical checkout path hash** — The storage root is settled; defining <project> determines isolation and ownership boundaries for subsequent cleanup and retention decisions.
  - Ruled out: _Persistent registered project ID_, _Repository identity shared across checkouts_
- **Registered ownership with liveness checks** — The checkout path hash establishes which project owns a directory; cleanup also needs to establish whether a process still owns its contents before retention or disk-pressure rules can safely remove them.
  - Ruled out: _Process identity only_, _Age and inactivity only_
- **Separate scratch, caches, and evidence** — Project identity and active-work protection are settled. Retention determines which inactive data routine cleanup and later disk-pressure handling may reclaim, including regenerable VS Code test-profile caches.
  - Ruled out: _One retention window for everything_, _Producer-defined retention_
- **Allow aged unregistered data** — Registered ownership and separate scratch, cache, and evidence retention are settled; this decision defines whether unknown or uncertain entries can ever be removed automatically.
  - Ruled out: _Registered and explicitly eligible_, _Require confirmation for every cleanup_
- **Alert without changing behavior** — Separate retention classes and ownership checks are settled; this decision determines whether disk pressure changes cleanup timing, retention, or admission of new work.
  - Ruled out: _Accelerate safe cleanup, then restrict new work_, _Shorten inactive scratch and cache retention_
- **Scratch 1 hour; caches 1 day; evidence 7 days** — Separate retention classes and protection for active work are settled. Because disk pressure only triggers alerts, the ordinary retention defaults determine how quickly eligible data is reclaimed.
  - Ruled out: _Scratch 1 day; caches 7 days; evidence 30 days_, _Scratch 7 days; caches 30 days; evidence 90 days_
- **All insrc-controlled producers** — Identity, ownership, cleanup eligibility, retention defaults, and disk-pressure behavior are settled; migration scope determines whether the initial rollout addresses the observed test-cache growth.
  - Ruled out: _Daemon and agents first_, _Largest producers first_
- **1 day** — Cleanup already permits aged unregistered data, but its eligibility threshold is unset. Seven days matches the longest agreed retention class when classification and ownership are unavailable.
  - Ruled out: _7 days_, _1 hour_
- **Every hour** — Retention and the 1-day unregistered-data grace period are settled; this sets only the configurable default scan interval.
  - Ruled out: _Every 15 minutes_, _Every day_

## Citations

- **[[c1]]** `step-output` `s1`
