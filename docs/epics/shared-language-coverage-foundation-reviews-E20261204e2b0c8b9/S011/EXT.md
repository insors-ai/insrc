<!-- insrc:artifact EXT-e2b0c8b9b30b6a93-s11 -->

# Extend: shared-language-coverage-foundation-reviews — Say 'not checked' when a language's tools have moved on

> **Extends Epic `shared-language-coverage-foundation-reviews`** — this builds on existing docs + code; no new Epic was created.

**Scope:** M   ·   **New Story:** `s11`

This builds on the existing Epic 'shared language coverage foundation for reviews' by adding one Story for version drift: unknown lockfile and manifest format versions, default commands that depend on the installed tool's version, and unfamiliar lock-like files. It touches what Story s1 (already built) lets a language describe, and what the approved designs of s2 (which projects are not checked) and s7 (which commands the build gate uses) say, so those need to be checked against it.

## Added Story

### s11: Say 'not checked' when a language's tools have moved on

**User value:** A maintainer whose tools write a newer lockfile or manifest format, or a lockfile under a new name, is told the project was not checked and why, and a build never runs default commands meant for a different tool version.

**Acceptance criteria:**
- **ac1:** Given a project whose lockfile or manifest states a format version that its language does not list as readable, when what the repository contains is checked, then the project is reported as not checked, naming the file and the version it states, and never as clean.
- **ac2:** Given a lockfile or manifest that states no format version and holds something the language's reader does not understand, when it is read, then the reader refuses it and the project is reported as not checked, naming the file.
- **ac3:** Given a language that lists default typecheck and test commands for each tool version it supports, an installed tool of a listed version and no command set for the repository, when the build gate chooses the commands, then it asks the installed tool for its version inside the repository, where it will run the commands, and uses the defaults listed for that version.
- **ac4:** Given an installed tool of a version the language does not list and no command set for the repository, when the build gate chooses the commands, then no default command is used.
- **ac5:** Given a command set for the repository, when the build gate chooses the commands, then the repository's command is used whichever tool version is installed.
- **ac6:** Given any part of the framework other than the build gate, when it needs to know about a project's language, then it does not ask a tool for its version.
- **ac7:** Given a file in a project's folder that no language reads and the shared marker list does not know, whose name looks like a lockfile, when what the repository contains is checked, then that project is reported as not checked and the file is named.

## Building on

- `doc` docs/plans/language-coverage-decisions.md#version-drift-2026-12-04 — each language lists the lockfile and manifest
- `code` src/workflow/language-coverage/unit.ts:44 — readonly typecheckCommand: readonly string[] | null;
- `code` src/workflow/language-coverage/unit.ts:45 — readonly testCommand: readonly string[] | null;
- `code` src/workflow/language-coverage/marker-catalogue.ts:35 — marker('bun', 'JavaScript and TypeScript', 'bun.lock', 'bun.lockb'),

## Next

Proposed HLD amendment `AMD-e2b0c8b9b30b6a93-1` (pending approval — it adds the new Story's boundary).

Approve the HLD amendment (`AMD-e2b0c8b9b30b6a93-1`) and the updated Epic, then run `design.story` for the new Story `s11` to produce its LLD.

```
insrc_workflow_step phase=start workflow=design.story params={"epicHash":"e2b0c8b9b30b6a93","storyId":"s11"}
```
