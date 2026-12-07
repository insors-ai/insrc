<!-- insrc:artifact LLD-233f7662debd5610-s1 -->

# LLD: STORY-233f7662debd5610-s1 — Fix Linux dev upgrade daemon launch admission from packaged IDEs

## Summary

**Epic:** `fix-linux-dev-upgrade-daemon-launch`
**HLD base run:** `wf-1796616008319-89w21b`
**HLD effective hash:** `72485c075350...`

The private qualification broker uses one 128-entry history for every timing request. On Linux ARM64, repeated authenticated manager inspections filled that history and the broker rejected the successor wrapper’s timing request before it could seek a live daemon grant. Keep one coverage record per release phase and role so long IDE upgrades can complete without exhausting the broker.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Does not apply**: Standalone fix for approved issue under its own identity

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `openInstallerPrivateDelivery`

```typescript
({ root, scope, assertOwner, assets, descriptors, ideScripts, timingProfile, signal }: PrivateDeliveryOptions) => Promise<PrivateDeliveryBroker>
```

**Parameters:**
- `options: PrivateDeliveryOptions` — Existing private qualification scope, owner assertion, selected delivery inputs and optional timing policy.

**Returns:** `Promise<PrivateDeliveryBroker>` — Existing owned broker with advance, observe and close operations. Type names describe the existing structural contract.

**Errors:**
- `HTTP refusal` when Existing owner, authentication, routing, capacity or phase checks fail.

**Preconditions:**
- The private request passes the existing scope and credential checks. The native lock and harness owner remain valid.

**Postconditions:**
- For every accepted timing request, serve the same profile response the broker would serve without evidence recording.
- A first admitted endpoint and role adds a coverage row. Subsequent admissions of that endpoint and role add no row.
- Broker observation retains predecessor and successor coverage independently.

## 4. Data model changes

### 4.1 `Private qualification timing evidence` — invariant-change

The broker owns one record per active endpoint phase and role. It emits coverage to the exact qualification runner in first-seen order. Existing rows retain endpoint, role and profile. The broker admits only one configured profile per run, two endpoint phases and six known roles, giving at most 12 rows. The runner already checks presence by endpoint, role and profile and can read the older timing arrays with repeated rows. Request count does not affect timing admission or promotion eligibility.

**Call sites:**
- `scripts/installer-private-delivery.mjs:104-126`
- `scripts/run-exact-installer-qualification.mjs:535-547`

## 5. Error paths

**Error cases**

- **Broker loses its owner or receives a request with mismatched private scope** (terminal)
  - Detection: The existing credential, scope, socket and owner-lock checks reject the request before the timing role is processed.
  - Response: Refuse through the existing broker route. Retained coverage grants no authority to later requests.
  - User impact: The qualification phase remains failed when owner admission cannot be proven.
- **A timed phase lacks required successor role coverage** (recoverable)
  - Detection: The existing phase runner cannot find the required endpoint, role and profile tuple in broker evidence.
  - Response: Keep the phase failed and retain its real artifacts and closure evidence.
  - User impact: The candidate cannot use that phase for promotion.
- **The live daemon launch grant fails after qualification timing** (terminal)
  - Detection: The existing live session authorization rejects or fails to prove spawn, lease or store admission.
  - Response: Keep the existing fail-closed handling and uncertain-upgrade state.
  - User impact: The successor remains unavailable and the manager retains the original recovery semantics.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| More than 128 legitimate repeated manager timing requests before the successor starts. | Every valid timing request receives its normal response. The successor wrapper and other required roles can still obtain timing and each retain coverage. |
| The same role is admitted on predecessor and successor under the same configured profile. | The evidence contains two rows, one per release phase. |
| The ordinary profile is admitted or no qualification owner is configured. | The normal broker response stays HTTP 204. A process without a qualification hint continues its ordinary startup path. |

**Invariants to preserve**

- Scope, owner, native lock, role and request validation stay ahead of evidence recording. [[c2]]
- Profile admission remains independent of the live spawn, lease and store authorization checks. [[c4]]
- Qualification requires evidence of all role and endpoint combinations already required by the exact runner. [[c3]]
- Original failures remain failed. Use only immutable candidate identities and verified receipt closure for promotion. [[c7]]

## 6. Test strategy

**Test framework:** `Node.js node:test through the repository-owned test harness for focused integration. The existing native exact qualification runner and packaged IDE fixtures for live proof.`

**Test levels**

- **integration** — Run the real broker and timing client on a fresh owned scope before native replays.
  - Subjects: `authenticated timing evidence saturation cannot deny the successor wrapper`, `predecessor and successor role coverage remains independent and bounded`, `normal and slow profile responses and existing owner rejection behavior remain valid`
  - Fixtures: `The existing private timing broker fixture and fresh wrapper subprocess in scripts/__tests__/installer-exact-manual-qualification.test.ts`
- **live** — Prove the actual packaged IDE dev upgrades complete on Linux after the focused regression passes.
  - Subjects: `exact Linux VS Code dev successor activates in the native terminal`, `exact Linux JetBrains dev successor activates in the native terminal`
  - Fixtures: `The existing Linux ARM64 OrbStack guest with isolated fixture homes, the eligible sealed bytes, real packaged IDEs and fresh per-phase owners.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `authenticated timing evidence saturation cannot deny the successor wrapper`, `predecessor and successor role coverage remains independent and bounded` |
| `ac2` | `normal and slow profile responses and existing owner rejection behavior remain valid` |
| `ac3` | `exact Linux VS Code dev successor activates in the native terminal`, `exact Linux JetBrains dev successor activates in the native terminal` |

## 7. Migration

**State before:** The current qualification broker counts all admitted timing requests in a transient array. It refuses further requests after 128 rows. The runner checks role and endpoint presence (c2 and c3).

**State after:** Each new owned qualification broker keeps timing coverage per endpoint phase and role. Existing daemon installations and archived receipts need no migration.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Start the corrected broker for a newly admitted private qualification phase after the preceding owner closes. Keep recovered failures and completed receipts in their original runs. — ↩ rollbackable

**Backward compat:** Existing evidence arrays remain readable, including arrays with repeated admissions. The correction does not modify the public installer or daemon API, installed directory layout or receipt schema.

## 8. Alternatives considered

### 8.1 a1: One timing record per release phase and role — **CHOSEN**

Keep bounded coverage evidence while serving every otherwise valid timing request.

Store the first authenticated timing admission for each endpoint phase and role in the existing evidence array. A repeated request still passes all existing owner and request checks and receives the same profile response.

### 8.2 a2: Bounded timing counts alongside coverage

Keep per-role coverage and a saturating count of duplicate admissions.

Track one entry per phase and role with an additional request count that saturates safely. Keep request authorization independent of evidence size.

**Rejected because:** Meets the same issue requirements and adds counters that no current consumer uses.

## 9. References

- **[[c1]]** `doc` `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/installer-e6ab560bd85d30c1/lifetime-admission/linux/timing-evidence-cap/probe-result.json` — "The owned diagnostic sends real authenticated manager-role and wrapper timing requests. The successor refusal is reproduced, while the original native failures have no retained broker counts."
- **[[c2]]** `code` `scripts/installer-private-delivery.mjs:104-126`
- **[[c3]]** `code` `scripts/run-exact-installer-qualification.mjs:535-547`
- **[[c4]]** `code` `src/installer/lifetime-entry.ts:8-20`
- **[[c5]]** `code` `src/installer/discovery-entry.ts:30-62`
- **[[c6]]** `doc` `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/installer-e6ab560bd85d30c1/lifetime-admission/linux/jetbrains-bundle/exact-private-child-timing.json`
- **[[c7]]** `doc` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/PLAN.md`
- **[[c8]]** `code` `src/installer/manager-entry.ts:25-46`
- **[[c9]]** `code` `scripts/__tests__/installer-exact-manual-qualification.test.ts:272`
- **[[c10]]** `code` `src/installer/live-admission.ts`
