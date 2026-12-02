<!-- insrc:artifact PLAN-a4fd2ab613f53dc7-s1 -->

# Plan: STORY-a4fd2ab613f53dc7-s1

## Summary

**Epic:** `expose-immediate-shutdown-eligibility-exact-live`
**LLD run:** `wf-1796232578566-58uyzu`
**LLD effective hash:** `694342628b2e...`

Build the read-only proof across the existing daemon status and live manager endpoints, then bind it to the selected installation in canonical discovery. Verify each layer with focused Node 22 tests and finish with a composed host test of positive, unsupported and stale drain observations.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: The plan belongs to the standalone bugfix.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Verify immediate shutdown eligibility in the selected daemon | M | — | — | unit: ordinary-lifecycle-status-keeps-identity-reply; unit: opt-in-status-proves-only-exact-supported-graceful-drain | [[c1]] [[c4]] [[c5]] [[c6]] |
| 2 | **`t2`** Expose the exact acknowledged drain through live manager control | M | — | `t1` | integration: eligibility-probe-never-dispatches-a-shutdown; integration: live-manager-eligibility-requires-graceful-ack-and-daemon-proof; integration: inspection-cancellation-closes-only-the-proof-query | [[c2]] [[c4]] [[c5]] [[c7]] [[c8]] |
| 3 | **`t3`** Project verified eligibility in canonical installer discovery | M | — | `t2` | integration: canonical-discovery-publishes-exact-live-drain-only; integration: older-and-unsupported-peers-preserve-graceful-progress; integration: stale-owner-or-instance-withholds-eligibility | [[c3]] [[c4]] [[c5]] [[c9]] [[c10]] |

### 2.1 TASK-a4fd2ab613f53dc7-s1-t1 — Verify immediate shutdown eligibility in the selected daemon

Add the opt-in read-only lifecycle status reply and bind it to the exact armed graceful request in the running daemon.

**Acceptance checks:**
- The opt-in request authenticates with the existing lifecycle credentials and binds its operation to the selected quiescing controller state and the exact durable graceful request.
- Positive eligibility requires the running selected daemon to be draining under the same armed request and to own its native immediate-exit callback. Unsupported targets and ineligible states never produce a positive result.
- Ordinary status still returns the strict identity-only response. Eligibility checks do not arm a shutdown, call a shutdown action, change leases, or alter the normal shutdown response.

### 2.2 TASK-a4fd2ab613f53dc7-s1-t2 — Expose the exact acknowledged drain through live manager control

Read the selected daemon's eligibility through the lifecycle peer and expose it through the live manager's existing private operation-control endpoint.

**Acceptance checks:**
- Both the full-lifetime owner and the shutdown-only fallback register the read-only callback. The private bounded query has its own strict frame, validates the current owner record and lease, and never calls the existing immediate mutation handler.
- A positive reply requires the original matching graceful acknowledgement, the same selected operation and instance, a positive authenticated daemon reply, and a final owner and controller recheck. Pending, duplicate or accepted escalation, stale owners, unsupported peers, and changed state withhold fresh eligibility.
- Preserve existing graceful progress and immediate forwarding. Apply the owner-side proof deadline and cancel the authenticated daemon query when it expires or the requesting inspection socket closes. Release only the probe’s connection.

### 2.3 TASK-a4fd2ab613f53dc7-s1-t3 — Project verified eligibility in canonical installer discovery

Return optional immediateStop in the canonical snapshot after validating the bounded live-owner proof, then check the composed owner-to-discovery path with focused host tests.

**Acceptance checks:**
- Project only operation ID, selected release ID and daemon instance ID. Emit the field only for a busy quiescing operation with a matching live owner proof and unchanged selected snapshot. The shared schema admits the optional bounded record and rejects invalid fields.
- Make at most one proof attempt of at most one second within inspection cancellation. Legacy, unsupported, malformed, late and uncertain proof cases leave eligibility absent while retaining valid selected endpoint, verified MCP entry and operation state. A changed selection uses the existing uncertain result.
- Preserve raw installed-manager inspection and legacy shutdown behavior. Exercise the composed path on disposable host fixtures, including supported and unsupported peers, stale proof, absent capability and ordinary selected readiness.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| ordinary-lifecycle-status-keeps-identity-reply | `t1` |
| opt-in-status-proves-only-exact-supported-graceful-drain | `t1`, `t2` |
| eligibility-probe-never-dispatches-a-shutdown | `t2`, `t3` |
| live-manager-eligibility-requires-graceful-ack-and-daemon-proof | `t2` |
| canonical-discovery-publishes-exact-live-drain-only | `t3` |
| older-and-unsupported-peers-preserve-graceful-progress | `t3` |
| stale-owner-or-instance-withholds-eligibility | `t2`, `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:39`
- **[[c2]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:61`
- **[[c3]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:88`
- **[[c4]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:152`
- **[[c5]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:186`
- **[[c6]]** `analyze-bundle` `src/daemon/installation-lifecycle.ts:46-59`
- **[[c7]]** `analyze-bundle` `src/installer/operation-control.ts:59-159`
- **[[c8]]** `analyze-bundle` `src/installer/manager.ts:542-582`
- **[[c9]]** `analyze-bundle` `src/installer/discovery-entry.ts:83-123`
- **[[c10]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/LLD.md:208`
