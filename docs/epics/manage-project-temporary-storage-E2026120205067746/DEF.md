<!-- insrc:artifact DEF-05067746c91deddd -->

# Epic: manage-project-temporary-storage

## Summary

**Flavor:** new-capability
**Seeded from:** `SPEC-bae722a7aad2cdcb`
**Tracker:** [insors-ai/insrc#453](https://github.com/insors-ai/insrc/issues/453)

Project work gets a predictable place to put temporary files, and eligible data is reclaimed automatically. Agents and the daemon share the same project identity and storage rules. Active work and retained evidence are protected while the system alerts when the temp volume stays under pressure.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)

## 1. Problem

Insrc daemons, agents and test subprocesses create temporary output through separate producer-specific paths and lifecycles. The temp filesystem can fill even when most of the pressure comes from regenerable data, while some directories also contain evidence or active work that is unsafe to remove. Operators currently have to inspect occupancy and distinguish the two manually. [[c1]] [[c2]] [[c3]]

## 2. Functional requirements

- **E2026120205067746:FR001** — Insrc-controlled temporary work follows one project-scoped identity and uses one managed storage boundary.
- **E2026120205067746:FR002** — Maintenance reclaims eligible temporary data while retaining active work and protected evidence.
- **E2026120205067746:FR003** — The rollout routes daemon, agent, subprocess and test output into managed storage and alerts when cleanup leaves the temp volume under pressure.

**s1:**

- **E2026120205067746:S001:FR001** — Resolve a shared, canonical project temp identity through MCP.
- **E2026120205067746:S001:FR002** — Record, renew and release temp ownership and protect pinned evidence.

**s2:**

- **E2026120205067746:S002:FR001** — Run the two cleanup modes at a configurable interval with hourly default.
- **E2026120205067746:S002:FR002** — Apply configurable scratch, cache and evidence retention, protect active and pinned work, and report persistent pressure.

**s3:**

- **E2026120205067746:S003:FR001** — Deliver actionable managed-temp instructions through daemon refresh and supported packaged host setup.

**s4:**

- **E2026120205067746:S004:FR001** — Move all insrc-controlled temp producers onto the shared contract and verify end-to-end cleanup with existing workflows.

## 3. Non-goals

- **Clean up historical unmanaged temp files or paths outside the managed root.** — Those paths are outside the ownership boundary of this Epic.
- **Manage temp data produced outside insrc control.** — Insrc can make ownership and retention guarantees for its own producers.
- **Accelerate scheduling, shorten registered retention, or defer work because high usage persists.** — The selected persistent-pressure response is an alert.
- **Share temp identity across checkouts or use persistent project IDs.** — The approved boundary is the full canonical checkout path.

## 4. Assumptions

- `med` The deployment can measure usage for the filesystem backing the managed temp root. [[c1]]
- `med` Insrc-controlled callers can receive the managed path and identify or register their work. [[c1]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | contract | Every insrc-controlled producer uses <OS temp>/.insrc/temp/<project>. MCP and the daemon share one full canonical checkout path hashing function. | [[c1]] |
| `k2` | invariant | Registered work has process identity with a renewable lease. Live or uncertain registered ownership and pinned evidence are protected in both cleanup modes. Cleanup stays inside the managed root. | [[c1]] |
| `k3` | contract | Checks run hourly by default on a configurable interval. Inactive registered retention defaults are configurable at 1 hour for scratch, 1 day for cache and 7 days for evidence. | [[c1]] |
| `k4` | contract | Normal mode at or below 85% filesystem usage cleans only eligible registered entries. Pressure mode above 85% also permits unregistered entries in the managed tree to be reclaimed after 1 day unchanged. | [[c1]] |
| `k5` | stakeholder | If usage stays above 85% after cleanup, alert the user and keep the configured cadence, registered-data retention and job admission rules. | [[c1]] |
| `k6` | contract | Agent guidance appears in the canonical injected steering and reaches packaged host setup. It explains MCP resolution, registration, renewal, classification, subprocess temp routing, release and evidence pinning. | [[c1]] |

## 6. Stories

### 6.1 STORY-05067746c91deddd-s1 — Resolve project temp paths and protect work

**User value:** `size: M`

Agents and daemon processes can locate the same workspace temp area and protect work in progress.

**Acceptance criteria:**

- **ac1:** Given A project is reachable by aliases of the same full checkout path and a separate worktree also exists, when The daemon and an MCP caller resolve the projects, then Aliases resolve to one project key and temp root, while the separate worktree gets its own root below the OS temp directory. _(operationalizes `k1`)_
- **ac2:** Given A producer owns registered temporary work with a renewable lease, when The producer renews or releases the lease, or an old PID is reused, then The recorded ownership distinguishes current work from abandoned work and preserves ambiguous ownership. _(operationalizes `k2`)_
- **ac3:** Given An entry contains evidence that must survive routine cleanup, when A producer pins it or completes the owning work, then The protection and retention class remain visible independently of the owner's lifetime. _(operationalizes `k2`, `k3`)_

### 6.2 STORY-05067746c91deddd-s2 — Clean project temp storage in the daemon

**User value:** `size: L`

Eligible temp files are reclaimed regularly while active work and required evidence stay available.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac1:** Given The managed volume is at or below 85% and entries span all retention classes, when A configured maintenance sweep runs, then Only registered, confirmed-inactive entries past their class retention are eligible for cleanup. _(operationalizes `k2`, `k3`, `k4`)_
- **ac2:** Given The managed volume is above 85% and has unregistered entries of different ages, when A pressure sweep runs, then Unregistered entries unchanged for at least one day become eligible within managed project roots, while younger entries and protected work survive. _(operationalizes `k2`, `k4`)_
- **ac3:** Given There are live or uncertain owners, pinned evidence and paths outside the managed tree, when A sweep runs in either mode, then The sweep preserves protected work and never deletes outside its managed boundary. _(operationalizes `k2`)_
- **ac4:** Given Cleanup leaves the backing filesystem above 85%, when The daemon completes the sweep, then The daemon alerts the user and applies the configured cadence, registered retention and job admission rules. _(operationalizes `k3`, `k5`)_

### 6.3 STORY-05067746c91deddd-s3 — Publish explicit temp guidance to agents

**User value:** `size: M`

Agents learn where to put temp files and how to keep the work and evidence they need.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac1:** Given An opted-in repository receives current steering or a supported packaged host initializes its steering, when An agent reads the injected shared instructions, then It can follow the MCP path resolution, classification, subprocess routing, lease lifecycle and evidence-pinning rules. _(operationalizes `k1`, `k2`, `k6`)_
- **ac2:** Given A repository or host already has its own guidance, when The managed steering block is refreshed, then The updated temp instructions appear through the existing managed steering mechanism while surrounding user guidance is preserved. _(operationalizes `k6`)_

### 6.4 STORY-05067746c91deddd-s4 — Adopt managed temp across controlled producers

**User value:** `size: L`

Daemon operations, agent subprocesses and tests use managed space, including the test-profile caches that prompted the cleanup.

**Depends on:** `s1`, `s2`, `s3`

**Acceptance criteria:**

- **ac1:** Given An insrc-controlled daemon operation, agent subprocess or test launcher needs temporary storage, when It starts work for a project, then It uses that project's managed temp area with ownership protection, including child temp paths and native VS Code test profiles. _(operationalizes `k1`, `k2`, `k6`)_
- **ac2:** Given A native VS Code test produces regenerable caches and qualification evidence, when The run completes and scheduled cleanup later evaluates it, then Eligible caches can be reclaimed independently of retained evidence and live work. _(operationalizes `k2`, `k3`, `k4`)_
- **ac3:** Given Existing temporary outputs lie outside managed storage, when The managed rollout and a later sweep are exercised, then Existing unmanaged data remains outside the cleaner's scope. _(operationalizes `k2`)_

## 7. References

- **[[c1]]** `prior-artifact` `docs/standalone/manage-project-temp-storage-E20261202bae722a7/SPEC.md`
- **[[c2]]** `code` `src/daemon/threads/maintenance.ts`
- **[[c3]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts:14`
- **[[c4]]** `code` `src/daemon/steering-inject.ts:243`

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/manage-project-temp-storage-E20261202bae722a7/SPEC.md`
- **[[c2]]** `code` `src/daemon/threads/maintenance.ts`
- **[[c3]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts:14`
- **[[c4]]** `code` `src/daemon/steering-inject.ts:243`
