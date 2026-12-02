# Managed temp authority qualification

This record covers the ownership and observation contract consumed by Story 2 cleanup and Story 3 agent steering. The [Story test record](./TESTS.md) carries results and the commit tested by the daemon.

## Platform and storage

- The qualification host ran Linux `7.0.0-44-generic` and Node `22.22.1`. Managed launches use the packaged native supervisor, Linux pidfds and subreaper drain evidence. MCP mutations also require kernel Unix peer credentials and `SO_PEERPIDFD`. Readiness reports `unsupported` when these capabilities cannot be verified.
- The isolated consumer fixture placed temporary payload under the host temp directory and authority state under the checkout's private qualification directory. On the qualification host those locations were on tmpfs and ext4, respectively. The authority state can be independently provisioned using `INSRC_MANAGED_TEMP_STATE` with an absolute state directory outside the disposable tree.
- Payload creation requires an owner-controlled `<OS temp>/.insrc` parent and a private managed subtree. Scope and candidate identity checks preserve work when directory identity changes, ownership is uncertain, or a mount or symlink obstructs observation.
- The exhaustion cases inject `ENOSPC` at separate payload and authority write boundaries. Mount observation tests include an injected nested mount record. Runtime behavior on other platforms and real disk saturation remain outside this qualification.

## Consumer outcomes

| Scenario | Contract outcome |
| --- | --- |
| Valid installed scope and matching checkout | Local and daemon resolution agree through aliases and restart. Scope discovery returns only validated registry-backed scopes. |
| Incomplete allocation, malformed record, or replaced scope | Observation returns `uncertain`. A claim attempt returns `blocked`, and a damaged scope catalog reports an error. |
| Valid directory inside a verified scope with complete metadata and zero registered overlap | Observation can return `proven-absent`. The cleanup worker still applies Story 2 eligibility and containment policy. |
| Process launch reserved or bound and awaiting drain | The entry remains protected. A matching native receipt makes reconciliation possible after the launcher exits. |
| Evidence held or a conflicting claim exists | The shared revision and transaction reject stale and conflicting decisions. Evidence retirement requires the hold authorization and preserves the original inactivity anchor. |
| Claimant is live or unverifiable | A different process cannot settle its claim. Unknown traversal or quarantine outcomes remain `unresolved`. |
| Writable authority and failed payload writes | The authority can record a claim without a payload write. If the authority cannot persist a claim, it returns `blocked` with the write failure and supplies no deletion authorization. |
| Agent compatibility or connection changes | MCP readiness distinguishes `ready`, `unsupported`, `scope-denied`, `unreachable`, and `failed` without creating managed payload or authority state. |

Qualification uses real subprocesses for scoped producers, a supervised child with a detached grandchild, independent claimant ownership and real daemon/MCP restart. Story 2 receives typed observation and claim failures, including stale revisions, protected entries, unknown targets, and authority exhaustion. Story 3 receives the live readiness result and scoped operation errors.
