# S003 current acceptance evidence

Epic impact: S001(s1) native TextDocument/proof/version/schema,300ms idle, source fidelity/recovery/actions and click-only Send remain unchanged; S002(s2) saved-only list/index/menu/store remain unchanged. Open tasks10/11 correct CodeMirror viewport highlighting and rollback test portability.11task identities/36named groups remain.

Runtime implementation is10e9b0748. Only explicit optional-field undefined type annotations followed native qualification; all4actual VSIX browser assets are byte-identical to all12native bindings and both TS configs pass.

Current evidence: T10-CONSOLIDATED-QUALIFICATION.json, self-review-fix-qualification/manifest.json, code-viewport.json, rollback.json and package.json.31safety/285offline cases pass, no skips; final7package/audit/typecheck cases pass. Original full1MiB/2MiB bounds and75/100/300ms clocks,500ms queryp95/150ms mountedp95+medianrender/1500ms ordinaryp95+latestack/2s lazy budgets unchanged. Original133Find rows and40typing samples pass on floor1.141.0/current1.148.0 Linux. All native/process cleanup is confirmed; raw slow samples retained.

{
  "floor": {
    "vscode": "1.141.0",
    "findRows": 133,
    "typingSamples": 40,
    "cohorts": {
      "cold": {
        "count": 20,
        "p95Ms": 205.5,
        "maxMs": 208.69999998807907
      },
      "warm": {
        "count": 40,
        "p95Ms": 213.30000001192093,
        "maxMs": 220
      },
      "mounted": {
        "count": 20,
        "p95Ms": 61.20000001788139,
        "maxMs": 314.5
      },
      "mounted-code": {
        "count": 20,
        "p95Ms": 67.90000000596046,
        "maxMs": 69.30000001192093
      },
      "mounted-caption": {
        "count": 20,
        "p95Ms": 68.30000001192093,
        "maxMs": 75.2999999821186
      },
      "lazy": {
        "count": 5,
        "p95Ms": 68,
        "maxMs": 68
      }
    },
    "typingMedianRenderMs": 105.24999998509884,
    "typingP95AckMs": 1175.0999999940395,
    "latestGroups": [
      {
        "group": "sustained",
        "latestAckMs": 1072.0999999940395
      },
      {
        "group": "burst",
        "latestAckMs": 1079.5
      },
      {
        "group": "resumed",
        "latestAckMs": 1201.8999999761581
      },
      {
        "group": "explicit-save",
        "latestAckMs": 881.8000000119209
      }
    ],
    "noMissingSkippedOrExcludedSamples": true
  },
  "current": {
    "vscode": "1.148.0",
    "findRows": 133,
    "typingSamples": 40,
    "cohorts": {
      "cold": {
        "count": 20,
        "p95Ms": 202.09999999403954,
        "maxMs": 209.40000000596046
      },
      "warm": {
        "count": 40,
        "p95Ms": 210,
        "maxMs": 221.2000000178814
      },
      "mounted": {
        "count": 20,
        "p95Ms": 62.10000002384186,
        "maxMs": 303
      },
      "mounted-code": {
        "count": 20,
        "p95Ms": 64.59999999403954,
        "maxMs": 65.5
      },
      "mounted-caption": {
        "count": 20,
        "p95Ms": 49.80000001192093,
        "maxMs": 50.400000005960464
      },
      "lazy": {
        "count": 5,
        "p95Ms": 69.7999999821186,
        "maxMs": 69.7999999821186
      }
    },
    "typingMedianRenderMs": 103.40000000596046,
    "typingP95AckMs": 1154.800000011921,
    "latestGroups": [
      {
        "group": "sustained",
        "latestAckMs": 1091.3999999761581
      },
      {
        "group": "burst",
        "latestAckMs": 1083
      },
      {
        "group": "resumed",
        "latestAckMs": 1197.699999988079
      },
      {
        "group": "explicit-save",
        "latestAckMs": 927.3000000119209
      }
    ],
    "noMissingSkippedOrExcludedSamples": true
  }
}

Old historical floor952.2/989.3ms cause remains unverified, with prior explicit user residual-risk instruction preserved. This is not a performance waiver or a claim to have diagnosed that old cause. Both registered task10timeouts and task11failed rounds remain history. Approved ISSUE-ccf85890d1e5dd27 is deferred to another session. Final human BUILD approval is pending; tests/evidence do not manufacture formal task acceptance.

Registered outcome: TESTS26 all16task10groups passed; late BUILD23 task10failed for the remaining diagnostic-focus read and historical task ordering. TESTS27 both task11groups passed; task11 transport timed out without a new BUILD observed beyond its judge deadline. See self-review-fix-qualification/registered-gates.json. Requested repairs are verified; no formal acceptance or human approval is claimed.

## Diagnostic-focus correction

The lazy-CM read, typing inspection/setup/status polls and shared Find-control reads now use context-fenced observation; actual clicks/keystrokes keep action mode. Behavioral no-focus/no-input and architecture guard tests pass, including the old expression-only action-path counterexample. Product source/asset bytes are unchanged.

Both search-only preliminary floor/current performance runs passed but are superseded: follow-up inspection found the typing/shared read path still needed correction. After the complete source correction, floor authoring/actions/lifecycle pass. The original133Find rows pass; the40typing samples expose a mandatory failure: median render108.85ms, ordinary p95ack1991.5ms versus1500ms, latest resumed acknowledgement1829.6ms. Current-host qualification was not started after that failure. Raw failure, cleanup and source/runtime identities are retained under diagnostic-focus-complete/. Same-renderer worker-start timing is around1.2s after most ordinary inputs; no cause is claimed, unchanged retry selected, focus artificially restored, sample excluded or budget/clock relaxed.

The requested diagnostic-read source defect is fixed, but build acceptance remains blocked by this latency failure and the previously disclosed historical task-order exception. Final human approval remains pending.

Registered correction outcome: transport timed out, then late BUILD24 recorded task10failed. TESTS28 records the mandatory live qualification groups as failed/incomplete. The late reason is floor acknowledgement latency failure, corrected current-host qualification missing after the mandatory stop, and historical task11ordering. The diagnostic-focus source correction and its regression tests pass; no human approval was applied. See diagnostic-focus-complete/registered-gate.json.

## Human override approval

BUILD24 was approved with an explicit human override at 2026-12-01T11:22:48.049Z; S003 completed through the registered approval tool. The latency failure, withheld current-host qualification, failed task verdicts and historical ordering exception remain recorded. This is not a passing performance qualification. Epic completion remains separate.
