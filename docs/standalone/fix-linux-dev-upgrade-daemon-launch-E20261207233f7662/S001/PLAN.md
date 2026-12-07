<!-- insrc:artifact PLAN-233f7662debd5610-s1 -->

# Plan: STORY-233f7662debd5610-s1

## Summary

**Epic:** `fix-linux-dev-upgrade-daemon-launch`
**LLD run:** `wf-1796616008319-89w21b`
**LLD effective hash:** `72485c075350...`

Make the qualification broker keep bounded timing evidence without refusing later valid requests. Prove the correction with the real broker and a fresh wrapper before staging a corrected Linux ARM64 candidate. Replay the two packaged dev upgrades under its new seal and keep the original evidence available for comparison.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone bugfix anchored to its approved ISSUE and LLD

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Separate timing admission from private evidence retention | S | — | — | integration: authenticated timing evidence saturation cannot deny the successor wrapper; integration: predecessor and successor role coverage remains independent and bounded; integration: normal and slow profile responses and existing owner rejection behavior remain valid | [[c1]] [[c2]] [[c3]] [[c4]] |
| 2 | **`t2`** Stage and verify a corrected native Linux candidate | M | — | `t1` | live: corrected Linux ARM64 candidate passes native staging and provenance checks | [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |
| 3 | **`t3`** Verify the two Linux packaged IDE dev upgrades | L | — | `t2` | live: exact Linux VS Code dev successor activates in the native terminal; live: exact Linux JetBrains dev successor activates in the native terminal | [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |

### 2.1 TASK-233f7662debd5610-s1-t1 — Separate timing admission from private evidence retention

Use the existing private broker and timing client. Keep one first-seen row per endpoint and role, independently of total valid requests.

**Acceptance checks:**
- After all current credential, scope, role, owner and socket checks, allow repeated valid manager timing requests without increasing evidence cardinality or exhausting admission.
- Preserve the audit row shape and hold at most 12 records per broker. Retain a role independently in predecessor and successor even when the profile is identical.
- Keep the ordinary and slow profile responses and existing refusal, closure and live-daemon authorization semantics. Use a focused regression covering more than 128 authenticated requests and a fresh successor wrapper.

### 2.2 TASK-233f7662debd5610-s1-t2 — Stage and verify a corrected native Linux candidate

Prepare a fresh immutable Linux ARM64 candidate from the corrected frozen checkout with a compatible predecessor and the pinned runtime.

**Acceptance checks:**
- Confirm USB and guest capacity and prove prior owned scopes closed. Use a private checkout and the measured OrbStack target with a clean source identity.
- Stage and verify the source, role digests, runtime and actual VS Code and JetBrains packages. Confirm the native publisher closed and its staging proof matches the new seal.
- Keep original candidates, failed receipts and five passing Linux receipts available under their original seal. Keep the active macOS qualification on its current seal.

### 2.3 TASK-233f7662debd5610-s1-t3 — Verify the two Linux packaged IDE dev upgrades

Replay exact VS Code and JetBrains dev upgrades sequentially using the new Linux candidate and independent private homes and owners.

**Acceptance checks:**
- Prove both exact source releases, native terminal consent and TUI, ordinary IDE gateway rebinding to the ready daemon and graceful predecessor and successor exits.
- Verify unchanged protected sentinel and owned closure for each phase. Archive both receipts and their evidence hashes under the new candidate. Preserve a failed attempt with its cause and recovery evidence.
- The full release matrix and promotion remain under the original release workflow. The five receipts for the old seal remain historical evidence.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| authenticated timing evidence saturation cannot deny the successor wrapper | `t1` |
| predecessor and successor role coverage remains independent and bounded | `t1` |
| normal and slow profile responses and existing owner rejection behavior remain valid | `t1` |
| exact Linux VS Code dev successor activates in the native terminal | `t3` |
| exact Linux JetBrains dev successor activates in the native terminal | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/fix-linux-dev-upgrade-daemon-launch-E20261207233f7662/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/fix-linux-dev-upgrade-daemon-launch-E20261207233f7662/S001/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/standalone/fix-linux-dev-upgrade-daemon-launch-E20261207233f7662/S001/LLD.md#5-error-paths`
- **[[c4]]** `prior-artifact` `docs/standalone/fix-linux-dev-upgrade-daemon-launch-E20261207233f7662/S001/LLD.md#6-test-strategy`
- **[[c5]]** `prior-artifact` `docs/standalone/fix-linux-dev-upgrade-daemon-launch-E20261207233f7662/S001/LLD.md#7-migration`
- **[[c6]]** `code` `scripts/run-exact-installer-qualification.mjs:37-61`
- **[[c7]]** `code` `scripts/installer-qualification-candidate.mjs:347-390`
