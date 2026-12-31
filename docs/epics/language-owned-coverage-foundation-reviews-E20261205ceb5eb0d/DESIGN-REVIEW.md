# Design review: S1–S12 story designs (ceb5eb0d010941f0)

Date: 2026-12-29.

## How it was done

The automated review is unavailable, so this review was done by hand. Four read-only reviewers each took three designs, grouped by what they hand each other. The controller then checked every HIGH finding and some MED findings against the design text and the code. This is not a review by a different party from the author.

**Checked** column: `yes` means the controller checked it; `reviewer` means only the reviewer did. `plausible` means the outcome was not demonstrated.

Not covered: the HTML diagrams and screen mocks, macOS and WSL2 behaviour, live advisory-service and model-provider behaviour. No tests were run.

`Sn` below means `S00n/LLD.md` (or `S0nn/LLD.md`) in this folder; `Sn:123` is a line number.

## Result

11 HIGH, 19 MED, 12 LOW. The designs should not be approved as they stand.

## HIGH

| ID | Stories | Finding | Checked |
|----|---------|---------|---------|
| H1 | S8, S9 | Decision 62 is not designed. | yes |
| H2 | S4, S9, S10 | The gatherer rejects unregistered repositories, so the suite cannot run. | yes |
| H3 | S1, S5, S9 | No story adds the `advisorySources` ledger field. | yes |
| H4 | S4 | The file walk can run programs configured by a nested repository. | yes, reproduced |
| H5 | S4 | Never-entered folders are only half applied. | yes |
| H6 | S12 | The set-up trigger at registration and daemon start cannot reach its target. | yes |
| H7 | S12, S1 | One flag number cannot track per-language set-up versions. | yes |
| H8 | S12, S4 | Set-up needs one-language-at-a-time gathering, which does not exist. | yes |
| H9 | S10, S2 | The suite cannot grant tooling permission or approvals. | yes |
| H10 | S11 | `languageCommands` does not fit the settings model. | yes |
| H11 | S11 | Trivial builds can fail the tests check with no way to pass. | yes |

**H1. Unsafe paths (decision 62).** S9:202 says a file whose path holds `?`, `{`, `}` or a backslash is listed as left out, and relies on S8 for an `unsafe-path` kind. S8 never mentions that kind, keeps the four kinds of the high-level design (S8:215) and only refuses a repository *folder* path with those characters (S8:78). A file such as `templates/{{name}}/a.ts` would be copied and audited. *Fix:* S8 adds the kind, leaves such files out (including submodule and named files) and tests it.

**H2. Registration check.** S4:89 and S4:92 throw for an unregistered `settingsRepo`. S9:103 says the runner asks and checks no registration, and S10 runs every example in a temporary repository it never registers. Every suite audit would be rejected, so no language could be declared complete. *Fix:* leave the check to the daemon callers.

**H3. Ledger field with no owner.** S5:264 expects S1 to have added `advisorySources` and only reads it. S9:640 says the owning story must build it first. S1 does not mention it. The build stops here. *Fix:* give the field to S1.

**H4. Programs run by the walk.** S4:343 reuses `lsFiles` unchanged, including for nested clones. It reaches `runShell` with no git isolation (`git_ls_files` → `readGit`). With `core.fsmonitor` set to a script in a temporary repository, `git ls-files -z --cached` ran the script (git 2.53.0). A nested folder with its own `.git/config`, for example from an extracted archive, would get code run, unsandboxed and without permission. *Fix:* run these listings isolated (`src/daemon/tools/git-isolation.ts` sets `core.fsmonitor=false`) and test with a hostile config.

**H5. Never-entered folders.** S4:103 excludes a project's never-entered files only from the relevance question. S4:102 still asks `claimProjects` for every walked directory, and the view given to the settler (S4:132) holds those files. A committed `node_modules` could be claimed as projects, open tooling sessions and put a language on hold. *Fix:* claim from the top down, ask nothing inside never-entered folders and drop those files from that language's view.

**H6. Set-up trigger.** S12:71 sends `security.bootstrap.run` from the `repo.add` handler. `repo.add` is indexing-class (`src/daemon/threads/method-class.ts:54`) and the indexing worker has no route to other threads (`indexing-worker.ts` passes no `nestedCall`). S12:386 also starts the boot pass after step 5c (`main.ts:425`), before session routing exists (`main.ts:605`). Both would fail and only be logged, and the planned test would still pass. *Fix:* give the indexing worker a route, start the boot pass after routing, and test that the run arrives.

**H7. Flag version.** Each language raises its own `bootstrapVersion` (S1:112). S12:302 stores the registry's highest one. With language A at 5 and B at 2, raising B to 3 never triggers set-up; neither does a newly shipped language at 1. *Fix:* store a version per language.

**H8. Per-language set-up.** S12:302 settles one language at a time, leaves stopped languages alone and attributes a timeout to the current language. `GatherRequest` (S4:83) has no language selector, and an aborted gather returns nothing. Stopped languages would still get model calls. *Fix:* add `languageIds` to the request, or have set-up build a one-language registry and gatherer.

**H9. Suite settings.** S10:294 says tooling stays off "unless the example's settings turn it on", but the example manifest (S10:243) has no settings and each example gets an empty store (S10:112). A language that needs its tool is always refused, so it can never pass. *Fix:* add a settings block to the manifest, and report a platform with no proven sandbox as skipped.

**H10. Per-language commands.** S11:309 adds `languageCommands`, one command pair per language, to the settings field list and claims no client change. Settings fields are only `string`, `boolean` or `enum` (`src/config/repo-fields.ts:45`) and a stored patch holds only those values (`repo-config-store.ts:46`). The key could not be set or read back. *Fix:* design its stored shape, set/get protocol and screens, or make it a file-only key.

**H11. Trivial builds.** S11:426 fails the tests check when no mapping is given and no language covers the touched files. A trivial build ignores `tests` (`validate.ts:386-389`), so no mapping can be given. A documentation-only change would fail; today it passes. It also contradicts S11:283 ("a language in use") and decision 54. *Fix:* keep today's pass when no touched file can be a test, and accept a mapping on trivial builds.

## MED

| ID | Stories | Finding and fix | Checked |
|----|---------|-----------------|---------|
| M1 | S9, S8 | Finding locations are accepted only as `path:line`. A line range, a column or an absolute path inside the copy could move a real finding out of the count and the report (S8:168, S9:232). Define the accepted forms; keep unparseable ones as unconfirmed and list them. | reviewer, plausible |
| M2 | S9 | The default receipt identity comes from `contentIdentity` (`run-security-review.ts:242`), which S9 no longer computes. Derive it from the snapshot identity. | yes |
| M3 | S4, S5 | Decision 60 requires each approved drop to be reported with its approval date. Neither design records or prints a date. | yes |
| M4 | S3, S6, S9 | The settlement lock is per settler instance. S9 builds its own settler on another thread, so a review and "Generate again" can call the model at once and undo each other's left-over list (against decision 102). Use one thread and one process-level lock. | reviewer (two) |
| M5 | S9 | The reply's coverage is cut (S9:205), but the whole coverage text also goes into the reply's markdown (S9:268). Render the reply from the cut section. | yes |
| M6 | S4, S2 | S4:530 reads `checkoutUnchanged: false` as "the tool wrote into its copy". S2:170 defines it as the *original* folder having changed. As written, S4 fails a language on any concurrent edit, and the test would assert the wrong thing. | yes |
| M7 | S2 | Removing a session folder fails on read-only subfolders (Go's module cache). Restore owner write permission first, without following links. | reviewer |
| M8 | S2 | A session copies everything except source-control folders, with a 2 GiB limit. This repository exceeds it, so tooling on it is always refused. Ignored secrets such as `.env` are also copied into a sandbox with network access. **Needs a decision.** | reviewer |
| M9 | S2 | A tool can leave a linked folder or a FIFO that the unsandboxed handler then reads. Give the session a contained file reader. | reviewer, plausible |
| M10 | S2 | The macOS profile allows all outbound network, which can include Unix sockets such as Docker's. Allow IP and the resolver only. | reviewer, plausible |
| M11 | S7 | S7:97 keeps the registry host when declaring it would help; the ac38 test (S7:455) requires no host for that case. Decision 15 needs it for the per-host count. | yes |
| M12 | S7 | Package names are sent as written. If the advisory service matches exactly, a differently spelled name comes back clean. Send the canonical name and add live tests. | reviewer, plausible |
| M13 | S1, S6 | The settings store's write queue is per thread (`repo-config-store.ts:188`), not daemon-wide, and the temporary file name can collide across threads. An approval or undo could be lost. Send writes to one thread or lock the file. | yes (two reviewers) |
| M14 | S12 | `already-running` is keyed by repository, so a second language's run, or a second approval's follow-up, is refused. Key by repository and language and exempt follow-ups. | reviewer |
| M15 | S3, S12 | The model call takes no abort signal, so the set-up time limit cannot stop a hung call, which then blocks the daemon-wide queue. Pass a signal to the provider. | reviewer |
| M16 | S1, S12 | `repo.remove` leaves the review settings. A different project cloned to the same path inherits tooling permission and approvals. **Needs a decision.** | reviewer, plausible |
| M17 | S11 | The per-project check plan leaves three things open: an empty test list currently fails a check (`validation-checks.ts:847`), test paths are not rebased to the project folder, and two languages in one folder have no file assignment. | reviewer |
| M18 | S11, S3 | Nothing supplies the `ToolProbe` the build gate passes to `inspectTools`. S3 should export a probe factory. | reviewer |
| M19 | S11 | It removes the `.test.ts` rule without saying what replaces the test-name prefix lookup and the builder guidance. | reviewer |

## LOW

- **L1 (S8):** deny rules cover only the registered folder, not the working-tree top or the main checkout of a linked worktree. Plausible.
- **L2 (S9):** a deleted named file still fails a review that continues without the model, at `handle-security-review-step.ts:387`.
- **L3 (S9):** a partly read project can show as audited as well as unread. Add `audited` only when nothing was unread.
- **L4 (S7):** the test row at S7:411 is wrong: `@acme/*` also matches `@acme/utils/deep` in the `ignore` package.
- **L5 (S7):** an oversized answer is described two ways; one retries and disables the source for the whole lookup. Use separate errors.
- **L6 (S7):** an affected entry with neither versions nor ranges comes out clean. It should be uncomparable.
- **L7 (S4):** matching must be case-sensitive (`ignorecase: false`), or `build/` also skips `Build/`.
- **L8 (S2):** rustup's `cargo` may not be visible in the sandbox; accepted abstract sockets include X11.
- **L9 (S3, S4):** S3 expects an unlistable folder to throw; S4 omits it silently and settles anyway, which can shorten a stored left-over list. Use `stored-only` when the walk is incomplete.
- **L10 (S12):** the flag write passes a number where the writer accepts string, boolean or null.
- **L11 (S12, S11):** `not-needed` means "the build goes on" in S12 and becomes an error in S11.
- **L12 (S10):** empty expectation lists pass. Reject such an example.

## Amendment note

Several draft amendments record a behaviour change as a new field with a descriptive name (19: "gitignore-style patterns"; 28: "versionRange and packageManager"). The high-level design text may read oddly once applied. Check it after approval.
