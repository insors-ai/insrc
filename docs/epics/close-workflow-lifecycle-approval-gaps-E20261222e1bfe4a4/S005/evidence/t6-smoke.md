# s5/t6 live restart check (2026-12-29)

Installed daemon on `e686a67ba` (pushed), throwaway repo `/home/subho/work/tmp/insrc-t6-s5`
(one file `src/add.ts`, registered: `schema none, conversion not-needed`). All calls through the
registered MCP tools `insrc_workflow_step` and `insrc_analyze_step`.

## 1. Runs part-way, then restart

- Workflow `stub`: start -> plan returned `emit_synthesize`, token `y1lnKYzZRKNJZd4RLxQHPg`.
- Analysis (`request`, repo scope, XS): start -> plan returned `emit_bundle`, token `rE0_A1LfoG8TrjHFJCNzJQ`.
- `~/.insrc/step-state/workflow/y1lnKYzZRKNJZd4RLxQHPg.json` (703 B) and
  `~/.insrc/step-state/analyze/rE0_A1LfoG8TrjHFJCNzJQ.json` (2373 B), mode 0600, directories 0700.
- `daemon-ctl.sh restart`: new daemon pid 741101.

## 2. Same tokens after the restart

- `insrc_workflow_step` synthesize with `y1lnKYzZRKNJZd4RLxQHPg` -> `next: done`,
  `docs/stub/t6-smoke-workflow-run-survives-daemon.md` written (run elapsed 39563 ms, across the restart).
- `insrc_analyze_step` bundle with `rE0_A1LfoG8TrjHFJCNzJQ` -> `next: done`, report complete.

## 3. Lookup messages (no "restart" wording)

- The finished workflow token again: "workflow state token 'y1lnKYzZRKNJZd4RLxQHPg' belongs to a run that
  has finished: it reached its last turn or was released. Start the run again with phase='start'."
- A never-issued analyze token: "analyze state token 'bogusTokenNeverIssued1' is not known to this daemon:
  it was never issued here, a later turn replaced it (use the token that turn returned), or it was removed
  because more than 100 newer runs were held. Start the run again with phase='start'." (`state-decode`, not retryable)
- Second restart (pid 743148), the finished workflow token again: the same "has finished" message,
  served from the file (both files now `status: finished`, `payload: null`).
- No step-state warning or error in `/tmp/.insrc/daemon.log`.

## Seen, not in scope

- The workflow lookup error carries code `internal` (the analyze one carries `state-decode`). The message is
  right; the code predates s5. Follow-up.

## Cleanup

Throwaway repo unregistered (`repo.remove`) and deleted. The two finished records stay in
`~/.insrc/step-state` and age out after 7 days.
