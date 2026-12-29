# s4/t9 live smoke — 2026-12-29

Daemon: installed at `b25aa3231` (pid 435454), restarted 11:13. VS Code extension 0.5.24 reinstalled from `b25aa3231`.
Fixtures (throwaway, outside /tmp): `git archive 66758e6e9~1 .insrc/artifacts docs` — this repository's records from before its own
conversion (1,432 record files, 56 amendments), committed in a fresh git repo.

## 1. repo.add on the older repository returns 'offered' and writes nothing — PASS
- `repo.add /home/subho/work/tmp/insrc-t9-older` →
  `{"ok":true,...,"conversion":{"schema":"older","conversion":"offered","changes":3548}}` in 1.7 s.
- No workflow record or marker was written; the only new file was the root `.gitignore` the existing registration step
  ("repo added: root ignore file created") always creates — not part of s4.
- VS Code: with the repository unregistered, `insrc: Register workspace` → Register showed the Convert notification
  (confirmed by the user). The user clicked **Convert**; the conversion completed at 11:40:39 (`.insrc/schema.json` version 2,
  no `convert-progress.json` left). A first registration at 11:32 through the activation prompt also offered it, but that
  window closed about a minute later and the notification went with it (see known limit below).

## 2. After conversion, insrc_triage is not refused and the 'applied' amendment reads as approved — PASS
- insrc-t9-older after conversion: 3,531 heads, every one with `meta.lifecycle`, none unreadable. Amendments: 35 approved,
  16 rejected, 5 drafts (were 35 approved / 16 rejected / 5 pending). `repo.add` again → `schema: current, conversion: not-needed`;
  `workflow.pending` reads 323 records.
- The snapshot has no flat 'applied' amendment, so a second fixture `insrc-t9-applied` set
  `AMD-2f27754d4ad00b8e-5` to `status: "applied"` (approvedAt 2026-10-20T08:43:12.646Z, approvedBy "user (explicit yes in chat,
  2026-10-20)"). Converted through the daemon (`repo.convert` apply): the head reads `status: approved`, `approval.at`
  2026-10-20T08:43:12.646Z, `approval.by.name` "user (explicit yes in chat, 2026-10-20)".
- `insrc_triage` start on insrc-t9-older and insrc-t9-applied → `next: emit_classification` (not refused). The triage step
  applies the repository-format guard on start (`src/daemon/steps/triage-step/handler.ts:37`).

## 3. insrc_triage on the empty repository is not refused — PASS
- `repo.add /home/subho/work/tmp/insrc-t9-empty` → `{"schema":"none","conversion":"not-needed"}`; `insrc_triage` start →
  `next: emit_classification`.

## 4. The forced failure leaves `git status --porcelain` empty and reports the failures — PASS after a fix
- Forced: every file and directory under `docs/epics/one-common-model-every-artifact-E202610192f27754d` made read-only, then apply.
- First run (daemon at `b25aa3231`): error "the conversion failed in the rename step and was rolled back to the committed state:
  EACCES …", failures `[{".insrc/artifacts", "the rename step failed: EACCES …"}]`; records and docs restored, but an untracked
  `.gitattributes` (and the journal line in `.gitignore`) was left: opening the record store in repo.convert adds them, outside
  the paths the rollback restores.
- Fixed under t3 in `f40a5b010` (repo.convert keeps both files' bytes before opening the store and restores them when the apply
  does not succeed; new test in `src/daemon/__tests__/repo-convert.test.ts`).
- Re-run on a fresh fixture `insrc-t9-forced` through the same `handleRepoConvert` in-process (the daemon was not restarted
  again): same error and failures; `git status --porcelain --untracked-files=all` prints nothing.

## Known limits seen
- A conversion offer shown in a VS Code window is lost if that window closes before it is answered; the only way to get it
  again is to unregister and register. Follow-up: an `insrc: Convert workflow records` command.
- A step-level failure names `.insrc/artifacts` and the step, not the record (t3 known limit).

## Cleanup
All four fixtures unregistered and deleted after the checks.
