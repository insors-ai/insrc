<!-- insrc:artifact LLD-234a7cbf82f2e3df-s1 -->

# LLD: STORY-234a7cbf82f2e3df-s1 — Apply macOS qualification timing to the installed daemon

## Summary

**Epic:** `apply-macos-qualification-timing-installed-daemon`
**HLD base run:** `wf-1798522421432-ixco9g`
**HLD effective hash:** `d100c12c95b8...`

The selected installed daemon admits the qualification profile through the private broker before application startup. The daemon reports its effective timing at readiness through its owned child channel, and the qualification runner matches the retained observation to the live installation.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: This LLD is anchored to the standalone ISSUE. The installer epic evidence supplies the integration acceptance context.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `prepareDaemonBoot`

```typescript
(entry: string) => Promise<ManagedDaemonBoot | undefined>
```

**Parameters:**
- `entry: string` — Path of the executing daemon entry verified by installed-launch admission.

**Returns:** `Promise<ManagedDaemonBoot | undefined>` — Returns verified managed boot state after any applicable private timing admission, or the existing unmanaged result.

**Errors:**
- `admission-unavailable` when A private qualification activation cannot obtain the policy from the matching live owner.

**Preconditions:**
- For a selected activation, installed entry, target, launch frame and live admission have been verified.

**Postconditions:**
- On a privately qualified activation, the fixed profile is admitted in this process before acquiring the data lease or importing the application. Unmanaged and migration boot retain their current semantics.

### 3.2 `runLifetime`

```typescript
(launch: InstalledLaunch, notify: (event: LifetimeEvent) => void, options?: LifetimeOptions) => Promise<void>
```

**Parameters:**
- `launch: InstalledLaunch` — Verified release, runtime and launch admission used to fork the daemon.
- `notify: (event: LifetimeEvent) => void` — Existing lifecycle notification sink.
- `options: LifetimeOptions` _(optional)_ — Existing readiness deadline and output stream options.

**Returns:** `Promise<void>` — Runs the existing lifetime and validates any qualification observation from the owned child.

**Errors:**
- `child-frame-invalid` when The private frame has a malformed timing value or does not match the fork and its readiness identity.

**Preconditions:**
- The wrapper owns the child IPC channel and matching live qualification phase, when present.

**Postconditions:**
- The wrapper submits one validated observation for a qualified ready activation and waits for its outcome within the private readiness path. Existing ordinary readiness and shutdown frames retain their shapes. Missing or failed evidence marks qualification incomplete.

### 3.3 `openInstallerPrivateDelivery`

```typescript
(options: PrivateDeliveryOptions) => Promise<PrivateDeliveryBroker>
```

**Parameters:**
- `options: PrivateDeliveryOptions` — Existing owned phase root, scope, artifact selection and fixed timing policy.

**Returns:** `Promise<PrivateDeliveryBroker>` — Existing private delivery service with a daemon role and an observation collection distinct from role requests.

**Errors:**
- `qualification-evidence-invalid` when An observation is missing, conflicting, malformed, expired, or mismatched to the active endpoint.

**Preconditions:**
- A live coordinator lease and native broker lock own the private phase root.

**Postconditions:**
- At most one distinct validated activation observation is retained for each expected endpoint and instance. The runner independently joins each required observation to the release, launch operation and live daemon instance it inspected.

## 4. Data model changes

### 4.1 `Private activation readiness frame` — field-add

The ready frame on the owned fork adds an optional qualification timing object containing the effective fixed profile, the process-local lifecycle verification and shutdown budgets, and the child PID. The daemon reads its effective policy directly at readiness. The wrapper validates the object and binds the record to the existing readiness identity, admitted launch session and fork PID. Normal launches keep the two-field frame. Migration frames are outside this extension.

```
Ready frame qualification timing is present only for privately admitted slow-vm activation. No persisted readiness schema revision.
```

**Call sites:**
- `src/daemon/application.ts`
- `src/installer/lifetime-wrapper.ts`

### 4.2 `Private broker daemon timing observation` — new

A private broker observation carries endpoint, release ID, daemon instance ID, session and operation IDs, child PID, profile and measured budget values. The phase owns zero or one distinct observation for each measured endpoint activation. The wrapper sends the observation over the existing authenticated local scope after validating child readiness, and the runner correlates it with its live managed inspection. Scope secrets and completion nonces stay out of retained evidence. Byte-identical repeats are idempotent and a conflicting repeat cannot replace evidence.

```
The exact private timing evidence file gains observed daemon records alongside requested roles. Missing records stay distinguishable from valid records with normal policy.
```

**Call sites:**
- `scripts/installer-private-delivery.mjs`
- `src/installer/qualification-delivery.ts`
- `src/installer/lifetime-wrapper.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **A selected activation has a private qualification hint with an absent, stale or mismatched owner.** (recoverable)
  - Detection: Installed-entry checks bind the home and launch; private delivery verifies the socket, scope, live owner and allowed fixed response.
  - Response: Use the existing private admission failure before acquiring the data lease. Preserve any predecessor and operation recovery through the existing manager rules.
  - User impact: The qualification activation cannot pass and keeps the original failure evidence.
- **The fork reaches readiness with missing, malformed or inconsistent qualification evidence.** (recoverable)
  - Detection: The wrapper checks the private ready frame and owned child PID against the launch. The runner requires the distinct observed record and compares instance, release, operation, expected phase and effective policy.
  - Response: Withhold qualification and retain the failure and closure evidence. A role request or copied scope value cannot satisfy the check.
  - User impact: A daemon that appears healthy cannot be used as proof of qualification timing.
- **Evidence submission fails or conflicts with a previously recorded activation.** (recoverable)
  - Detection: The broker validates the bounded payload, phase and owner at receipt, rejects mismatches and records submission or closure failures.
  - Response: Leave prior evidence intact. Report the attempt incomplete and use the existing owned cleanup and retry policy.
  - User impact: The failed attempt remains auditable.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Normal managed launch or unmanaged source launch with an ambient slow-vm selector. | The effective policy follows normal startup and no qualified observation is emitted. |
| Private qualification selects the normal profile. | The existing normal outcome is valid without a slow-vm observation. |
| Normal-profile predecessor in a deliberately mixed-version compatibility check. | The test may record compatibility but cannot satisfy an exact slow-vm predecessor evidence requirement. Run the T6 timing proof with declared proof-capable sealed inputs. |
| Byte-identical retry before the active endpoint changes. | One retained observation remains for that activation. A distinct installed upgrade has its own endpoint and identity. |
| Migration-only fork. | The existing migration channel and lease gate remain authoritative. It contributes no activation readiness evidence. |

**Invariants to preserve**

- A selector in the environment alone never admits a production timing policy. [[c1]]
- The installed daemon verifies its selected entry and live admission before obtaining the data lease. [[c2]]
- The broker is local, scoped to the owned phase and checks the current lock and lease on requests. [[c3]]
- The manager retains its existing installation identity and graceful shutdown evidence contracts. [[c4]]

## 7. Test strategy

**Test framework:** `Node 22 node:test with tsx and the owned test coordinator. Use the existing exact installer qualification harness for the macOS UTM run.`

**Test levels**

- **unit** — Verify private timing validation and scope boundaries while leaving normal startup policy intact.
  - Subjects: `Only a verified installed activation with the current private owner admits the fixed timing profile`, `Normal unmanaged and migration paths cannot infer private timing from the ambient selector`
  - Fixtures: `Existing private delivery timing fixture and managed daemon boot fixture`
- **contract** — Verify that timing delivery alone cannot satisfy an exact daemon timing observation.
  - Subjects: `Private readiness rejects absent malformed mismatched and replayed daemon timing evidence`, `The broker retains one matching daemon timing observation per expected endpoint`
  - Fixtures: `Owned fork readiness frames and controlled private broker`
- **integration** — Exercise real installed daemon startup with production entry and wrapper code.
  - Subjects: `The selected installed daemon reports its effective timing at readiness`, `The timing verdict matches exact inspected release instance and operation identity`
  - Fixtures: `Existing installed qualification harness with private phase owner and selected release entries`
- **smoke** — Confirm the exact built daemon on macOS under the slow profile and retain owned cleanup evidence.
  - Subjects: `An isolated macOS exact installer transition records process-local slow-vm timing for each required live daemon`
  - Fixtures: `UTM macOS guest on SSD and frozen proof-capable preflighted artifacts`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Only a verified installed activation with the current private owner admits the fixed timing profile`, `Normal unmanaged and migration paths cannot infer private timing from the ambient selector` |
| `ac2` | `Private readiness rejects absent malformed mismatched and replayed daemon timing evidence`, `The broker retains one matching daemon timing observation per expected endpoint`, `The timing verdict matches exact inspected release instance and operation identity` |
| `ac3` | `The selected installed daemon reports its effective timing at readiness`, `An isolated macOS exact installer transition records process-local slow-vm timing for each required live daemon` |

## 8. Migration

**State before:** The s1 private timing and managed startup analysis shows that the broker's existing timing rows prove profile delivery to control processes. Historical exact qualification records do not contain an effective installed-daemon observation.

**State after:** A new exact run against proof-capable sealed inputs retains a correlated activation observation for each required daemon. Normal installs and previously produced evidence remain readable.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Publish a matching wrapper and daemon in each sealed timing-proof input. Keep the existing release selection and rollback mechanics. — ↩ rollbackable
2. Run a fresh isolated macOS exact transition with the selected fixed artifacts and preserve its evidence alongside the historical evidence. — ↩ rollbackable

**Backward compat:** No on-disk user data migration is required. Current normal lifecycle messages remain compatible. Historical evidence stays at its recorded scope and the timing proof requirement applies to newly qualified artifacts.

## 9. Alternatives considered

### 9.1 a1: Broker admission and child readiness evidence — **CHOSEN**

Admit inside verified daemon boot and retain the effective policy reported on the daemon's existing private readiness channel.

Reuse the installed launch admission and broker. Carry the process's actual policy as a qualification-only part of the private readiness exchange. Bind the retained observation to the owned fork and match it against the exact installation inspection.

### 9.2 a2: Broker admission and direct daemon acknowledgement

Use two scope-authenticated broker calls from the daemon for delivery and effective policy acknowledgement.

After verified boot, the daemon requests the role's policy and later acknowledges its process-local policy directly to the broker, which correlates the acknowledgement with the exact installed release and instance.

**Rejected because:** The scope authorizes more than one actor, so the broker acknowledgement by itself does not identify the owned fork.

### 9.3 a3: Wrapper-authorized process preload

Pass the verified wrapper's qualification selection in a private launch preload and confirm the child's policy at readiness.

Extend the wrapper's process-launch configuration to load a dedicated qualification admission entry before daemon boot and still retain a child-origin readiness snapshot.

**Rejected because:** Preload placement adds an early startup authorization and packaging dependency the managed boot path already covers.

## 10. References

- **[[c1]]** `code` `src/installer/operation-time-budgets.mjs:25-45`
- **[[c2]]** `code` `src/daemon/managed-boot.ts:56-78`
- **[[c3]]** `code` `scripts/installer-private-delivery.mjs:79-127`
- **[[c4]]** `code` `src/installer/lifetime-wrapper.ts:75-146`
- **[[c5]]** `code` `src/daemon/application.ts:712-721`
- **[[c6]]** `code` `src/installer/qualification-delivery.ts:134-154`
- **[[c7]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/evidence/t6-qualification.md:410-426`
- **[[c8]]** `prior-artifact` `ISSUE-234a7cbf82f2e3df`
- **[[c9]]** `code` `scripts/__tests__/installer-exact-manual-qualification.test.ts`
- **[[c10]]** `code` `scripts/__tests__/installer-private-timing.test.ts`
