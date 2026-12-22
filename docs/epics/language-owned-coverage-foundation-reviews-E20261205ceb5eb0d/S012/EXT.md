<!-- insrc:artifact EXT-ceb5eb0d010941f0-s12 -->

# Extend: language-owned-coverage-foundation-reviews — Security bootstrap on repository registration

> **Extends Epic `language-owned-coverage-foundation-reviews`** — this builds on existing docs + code; no new Epic was created.

**Scope:** L   ·   **New Story:** `s12`

Extends Epic `language-owned-coverage-foundation-reviews` (ceb5eb0d010941f0): adds Story s12, the security bootstrap on repository registration, building on its approved DEF and HLD (sc4 review settings, sc6 pattern settlement, sc7 gatherer) and on the code in src/daemon/handler-runtime.ts (repo.add) and src/workflow/config/repo-config-store.ts (the repo-config writer).

## Added Story

### s12: Security bootstrap on repository registration

**User value:** A newly registered repository is prepared once with everything the security review, the build gate, the analyzer and the package tool need (settled patterns for each language and tool version), so none of them meets a repository with nothing stored. A flag in the repository's own settings entry makes this happen once, survives removing and registering the repository again, and is trusted only when the bootstrap finished and is still current.

**Acceptance criteria:**
- **ac1:** Given a repository that is registered for the first time and has no bootstrap flag, when the registration succeeds, then the daemon starts the security bootstrap for it without making the registration wait or fail, even if the bootstrap fails.
- **ac2:** Given a running bootstrap, when it finishes for every registered language, then the flag is written last, by the daemon alone, stating the state (complete or partial), when it ran, the languages covered and the digest of their default groups.
- **ac3:** Given a bootstrap that failed, was cancelled, or was cut short by a restart, when the flag has not been written, then the flag stays unset, and the next registration or retry runs the bootstrap again.
- **ac4:** Given a repository that was removed and registered again, whose entry says the bootstrap is complete and current, when it is registered again, then the bootstrap is skipped and nothing stored is regenerated.
- **ac5:** Given a repository whose flag is complete but names fewer languages or an older digest than the registry now has, when it is registered again or the daemon starts, then the flag is treated as out of date and the bootstrap runs again for what is new or changed.
- **ac6:** Given a repository settings file that cannot be read or is malformed, when the bootstrap checks or writes the flag, then the repository is not treated as bootstrapped, the file is not overwritten, and the bootstrap reports that settings are unreadable.
- **ac7:** Given an agent-facing tool or the generic repository settings call, when it tries to set, clear or change the flag, then the call is refused, and only the daemon's bootstrap and the Review settings re-run change it.
- **ac8:** Given two registrations or a registration and a re-run for the same repository at the same time, when both start the bootstrap, then one bootstrap runs and the other waits for it or reports that it is running.
- **ac9:** Given a language whose new patterns would drop files the defaults match, when the bootstrap settles it, then the version is stored as held for a person to approve in the Review settings surface, the bootstrap approves nothing, and project tooling permission is not changed.
- **ac10:** Given a running bootstrap, when the person cancels it or its time limit passes, then it stops, writes no flag, and the Review settings surface and the daemon log show what finished and what did not; model calls ran one at a time.
- **ac11:** Given a repository whose bootstrap is complete, when the person asks to regenerate from the Review settings surface, then the bootstrap runs again, changes only what regeneration changes, and clears no other setting.
- **ac12:** Given a daemon older than the one that wrote the flag, when it writes other keys of the same entry, then it keeps the flag key it does not know.

## Building on

- `code` src/daemon/handler-runtime.ts:360 — 'repo.add': async (params) => {
- `code` src/daemon/handler-runtime.ts:430 — 'repo.remove': async (params) => {
- `code` src/workflow/config/repo-config-store.ts:224 — export function writeRepoEntryKeys(
- `code` src/daemon/handler-runtime.ts:416 — const buildDefaults: BuildDefaultsOutcome = await applyBuildDefaults(
- `doc` docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/HLD.md:518 — **Phase G: other tools stop guessing, after TypeScript**

## Next

Proposed HLD amendment `AMD-ceb5eb0d010941f0-8` (pending approval — it adds the new Story's boundary).

Approve the HLD amendment (`AMD-ceb5eb0d010941f0-8`) and the updated Epic, then run `design.story` for the new Story `s12` to produce its LLD.

```
insrc_workflow_step phase=start workflow=design.story params={"epicHash":"ceb5eb0d010941f0","storyId":"s12"}
```
