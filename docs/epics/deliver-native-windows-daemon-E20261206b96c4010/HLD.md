<!-- insrc:artifact HLD-b96c401021db48d8 -->

# HLD: deliver-native-windows-daemon

## Summary

Windows clients use a private gateway into an explicitly verified WSL Linux environment. Authenticated setup and recovery work without a running daemon, while application IPC retains live Linux peer and process authority. Qualification runs the actual packaged paths in isolated installations; unchanged measured bytes become eligible for production only through separate signed activation authority after a published delivery receipt and human BUILD approvals.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Diagrams](#4-diagrams)
5. [Shared contracts](#5-shared-contracts)
6. [Story boundaries](#6-story-boundaries)
7. [Non-functional targets](#7-non-functional-targets)
8. [Rollout](#8-rollout)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Problem context

> See **DEF-b96c401021db48d8** § 1. Problem

## 2. Framework summary

Choose a1: per-client private WSL gateway with mode/state-specific bootstrap, controller and application admission; one Linux installation/store owner; explicit persistent-owner commit; shared transport/status/operation schemas; and a separate delivery ledger gating immutable production activation. Keep public daemon IPC and qualified Linux/macOS behavior. All native support remains unverified until the required actual Windows/WSL suite passes.

## 3. Architecture shape

### Admission states and authority (XR-01)

A verified selection identifies OS-owned registration plus explicit non-root Linux user, without pretending an installation exists. S1 fixed authenticated installer bootstrap owns enrollment and its recoverable private anchor reservation, independently of S3/S5. Enrollment can create an empty installation anchor; selected payload is optional until S5 install. It commits host binding only after Linux reservation is durable; an interrupted/corrupt anchor is recovery, not positive absence. Normal requests never silently enroll/adopt. Before enrollment, the bootstrap validates the fixed Linux per-user enrollment index and intended canonical application namespace with owned no-follow checks; inaccessible metadata, legacy/nonempty unknown content or a partial reservation is not absence and cannot be overwritten/adopted by setup. Positive absence means no installed payload in the verified intended namespace, including a healthy empty enrolled anchor, not proof that no similarly named installation exists anywhere. Existing installed source/bundle runtime guards remain and are augmented before effectful imports, store open or fallback.

| Route | Required authority | Daemon prerequisite | Allowed effects |
| --- | --- | --- | --- |
| S1 observe/enroll | Verified selection + fixed authenticated installer/bootstrap/runtime | None | Bounded preflight and explicit idempotent enrollment/repair only; no application work or stores. |
| sc4 control before enrollment | Verified selection + authenticated installer bootstrap | None | S5 read-only status only; absent is a verified observation, never a failed lookup. |
| sc4 enrolled control | Current binding + independently authenticated installer/controller/runtime and allowed admission role | None | Fixed S5 status/install/start/stop/update/recover/etc. Status/recovery use controller authority even if no selected payload/socket exists. No arbitrary commands or application relay. |
| sc4 rpc | Current binding + exact selected application release/runtime + qualification/activation grant | Retained actual daemon peer before hello and protected writes | Existing JSON-RPC only. |
| sc4 mcp/terminal | Current binding + exact packaged entry/runtime + qualification/activation grant | Any later daemon IPC independently verifies retained peer before protected bytes | Own Linux MCP/PTY entry; private framing stripped. Terminal setup must prove host console/ConPTY and Linux PTY. |

Fixed bootstrap resolution is authenticated installation/release inventory, never a caller path, shell interpolation, default distro/user or environment-variable bypass. Direct WSL-native installed entry points use the same admission distinctions. Healthy old retained authority may inspect/stop/recover an unqualified new candidate in the exact context; unverifiable old authority returns unresolved without executing changed code.

### Qualification subject and no-byte-change activation (XR-02)

S1 owns canonical domain-separated SHA256 codecs and strict signed-envelope verification; S5 owns source/managed lane release coordinates and activation. Freeze executable/source/build/runtime/native/schema/admission-policy bytes before measurement. The immutable policy allows authenticated installer, isolated qualification and production roles, but contains no mutable public-enabled success flag. Qualification authority is a separately signed grant from the existing qualification trust role with an exact fixture installation/harness/namespace and current environment subject. It admits the actual guarded packaged daemon, client and all four gateway paths so full delivery can be measured; it cannot target production installation anchors or user data. The runner creates no bypass and has no grant-signing privilege. Missing/failed evidence never grants public authority.

The environment subject canonically covers stable host/WSL/kernel/distro/architecture/glibc/UID/home/registration/backing/mount/capability/tool policy inputs. Boot/current counters and designated fixture identities are per-case observations; their exclusion from a stable fingerprint does not waive live boot/peer/owned-path checks. Case fixtures are explicitly mapped to their installation and mount identities. No production target is admitted solely because another fixture used similar paths: S1 must verify the exact qualified stable environment and current private production anchor/storage policy; changed relevant inputs require new evidence. The initial delivery profile remains exact and cannot silently widen to other hosts/users/filesystems.

After exact native proof and current human approvals, S8 publishes a delivery receipt. The existing authenticated release owner verifies that receipt and evidence, preserves archive/manifest/policy bytes and adds an external production-role signature/activation grant naming the measured artifact/environment, policy, receipt and monotonic sequence. Grants/signatures/receipts are external authorization/evidence envelopes; none is hashed as its own execution subject. Qualification and activation domains/keys/floors are distinct. S1/S5 reject fixture authority on production and changed subject bytes. Existing Linux qualification and Darwin promotion scripts are only partial reuse: add explicit WSL evidence/grant/promotion verification without relabeling existing deployment modes or weakening target checks.

### Actor ownership and persistent lifetime (XR-05)

Pre-enrollment S3 control has an S2 bootstrap scope bound to verified selection/UID/boot/incarnation, without a fictitious installation id or store permission. Each enrolled gateway/request has its own S2 request scope; accepted mutations have a separately retained transaction supervisor; a deliberately running daemon belongs to a persistent installation supervisor. Before startup/store grant, capture and durably record actor identity. S5 publishes selected actor plus pending persistent-owner intent under exclusion, verifies readiness, requests S2 native ownership COMMIT, and records the committed acknowledgement before publishing successful durable sc6 outcome. Retain the supervisor, exact daemon handle and descendant accountability. Source reuse maps to existing actor.commit/host.settled: preserve source journal V1 and its internal outcome-before-settle ordering, but withhold terminal sc6 success until settle/COMMIT and the extra operation ledger are durably reconciled. New Linux managed activation must implement the same observable boundary. An outcome cannot claim running success if commit is pending/unresolved.

EOF/cancel before durable acceptance drains request work only. After acceptance the transaction supervisor owns bounded completion/recovery independently of the host connection; cancellation joins that operation and cannot roll back a committed mutation implicitly. After persistent commit, closing a control/MCP/terminal session closes its request scope, not the installation daemon. Stop/uninstall use explicit bound control. Crash at any commit boundary leaves a fenced recoverable intent, not permission to kill by PID, recapture unknown descendants or grant a second store owner. All old connection leases stay attached to their actual incarnation on reconnect.

### Exact shared transport, status and errors (XR-03/06/07)

S3 owns openWslSession, WslByteChannel, strict codecs and generated Node/JVM protocol assets/golden vectors. The factory resolves only trusted system WSL plus fixed authenticated Linux bootstrap, retains host handles and S2 lifetime, and exposes channel only after successful hello. Admission/write/stream failures surface a typed WslGatewayError (JVM equivalent owns the same validated failure record), never a private unversioned error shape. Existing Socket-based IPC is adapted internally to this port after admission; no application write is triggered by raw child spawn/connect. A logical write resolves only after bounded enqueue/write progress; any possible application byte delivery before error marks requestWritten=true. close is idempotent, aborts admission/I/O, drains request work and returns confirmed or unresolved scope; awaitClosed joins I/O and native closure without fabricating a deadline success. Application cancellation retains existing method-specific semantics; no universal daemon cancel RPC is invented.

Host first sends exactly one length-prefixed WslOpenRequestV1. Bootstrap sends one matching hello or bounded failure; unknown/duplicate fields, invalid UTF-8/keys/versions/nonces/context/capabilities fail before application data. RPC/MCP become their existing raw byte protocol after admission. Terminal/control remain length-prefixed typed canonical JSON records, maximum 65536 encoded bytes per record. Terminal data uses strict canonical base64, at most 32768 decoded bytes; data may flow both ways, host alone sends resize/signal/eof, Linux alone sends exit. Resize columns/rows are integers 1..65535 in character cells; host signal allowlist is SIGINT/SIGTERM. Exit has exactly one of exitCode (integer0..255) or observed Linux signalNumber (integer1..64), the other null; observation does not authorize host injection of other signals. EOF is once, no later host data, exactly one terminal exit before close; missing exit is disconnected/unresolved, not synthetic exit0. No terminal framing enters a terminal emulator. Unsupported/redirected terminal yields terminal-required/terminal-unavailable. No extra inherited Linux FD through wsl.exe is assumed. S3 owns generic control framing and the admitted capability envelope; S5 supplies the logical sc6 payload codec/handler at application composition. S3 never imports the later S5 schema/implementation. Selection-control status restriction is enforced by that fixed S5 handler, not by a generic shell relay. Control uses correlated sc6 request/response records; one accepted mutation per installation exclusion, at most 64 outstanding reads, no arbitrary shell/executable/path fields. Per-session queued application bytes are bounded at 16MiB with producer backpressure and bounded stderr; existing RPC lane frame/inflight/depth/node/pending/abandoned limits remain. Warm15s/cold120s admission budgets are proposed; application deadlines remain per method and native measurement is still required.

S5 status returns positive absent, positive installed/running-or-stopped, or unavailable/recovery. There is no inference from missing fingerprint, running intent, process exit or isInstalled=false. Only explicit enrollment consent after verified status may lead to S1 enrollment and S5 install. Mutations use UUID operationId plus canonical command/input digest and origin installation/generation. Correlation requestId is not the dedup key. S5 reserves its additional durable Linux operation ledger before effects and retains results/non-replay tombstones for installation lifetime, including default uninstall. Inspect-operation queries use current verified binding plus original generation/id/digest; retained context history authorizes the read only, not old peer claims. Unknown/not-recorded never permits replay. Canonical digest includes all semantic input/grant/release coordinates; excludes only transient requestId/transport nonce. Source journal V1 stays unchanged; a new Linux-owned ledger is explicit work, not reliance on its last-outcome field. Both IDEs render the same schema and inspect possibly-written mutations before any new user action.

The closed S3 failure registry is shared by all producers/decoders. Mapping is normative: version/capability mismatch -> upgrade-required (version-unsupported/capability-missing); changed registration/UID/boot -> wrong-context (context-changed); unsafe storage/runtime/grant -> unqualified (unsafe-storage/runtime-mismatch/grant-invalid); wrong peer -> wrong-context (peer-mismatch); malformed/oversized frame -> protocol-invalid (frame-invalid); no real terminal -> terminal-required (terminal-unavailable); absent installation for application mode -> installation-absent; active transaction -> recovery-required (transaction-pending); busy lease -> busy; EOF/deadline -> disconnected (end-of-stream/deadline), unless unresolved native closure requires ownership-unresolved. S5 durable command refusals, including lane-switch-unsupported, are sc6 outcomes with their diagnostic record, not fabricated transport failures. Before dispatch requestWritten=false; after any possible delivery it is conservative true and operationId is retained when known. Parser failures with no valid nonce produce only a bounded failure and close. Adapters must not invent private codes or translate unavailable/recovery to absent.

### Workflow completion versus delivery completion (XR-04)

Existing BUILD human approval and Story/Epic roll-up stay unchanged; they are necessary lifecycle evidence, not a published deployment. No afterBuildApproval callback or always-enabled team signoff is assumed. S8 build produces a non-authorizing preview and tests finalizer positive/negative paths against isolated lifecycle fixtures. After real approvals the release operator invokes S8's explicit finalizer using deliveryId. The separate release-control ledger transitions preview -> pending-approvals -> finalizing -> published, or recovery-required; it never approves artifacts. Before publication verify all eight current BUILD revisions/content hashes/ranges/approvals, native required-case set, logs and retained fixture closure against the unchanged execution subject. Any drift invalidates the attempt.

Write immutable index/handoff files under an exclusive delivery-id journal, fsync and hash-read-back, then publish the receipt last. Retry the same subject/id joins or returns the same receipt; same id/different subject refuses. Missing/corrupt/partial receipt means not delivered even if workflow units are completed. Publication failure retains explicit pending/recovery status, and release owner/T7 admission require a valid published receipt rather than workflow completion or booleans. The finalizer writes no approved BUILD payload or attachment, has no approval/production key and cannot authorize cleanup. Receipt signing/activation belongs to the existing authenticated release owner with its own exact-subject and anti-replay checks. CleanupContractState remains requires-governed-revision until its specific revised artifact approvals exist, and destructiveCleanupQualified remains literal false. Preserve rangeBase690ecf038b9ac81a8826e2327d29e5bfc6b4ba49.

### Preserved deployment and compatibility boundaries

Daemon alone opens LMDB/Lance; registry membership still comes only from repo.add. S4 canonical Linux repository identity and declared locator mapping remain; reject DrvFS/9P/CIFS/NTFS, symlink escapes and foreign nested mounts for required stores/build/fixtures. Full tools/index/watch/persistence/credential/provider/workflow and packaged IDE journeys run in actual Windows-host WSL. Pressure/interruption uses dedicated disposable Linux filesystem fixtures with independent durable evidence/control; never fill a user/root volume or terminate a user distribution. Providers remain serial through local CLIs/Ollama, with no credential copy/direct cloud REST. Preserve qualified Linux/macOS lanes and real native peer/process checks; missing native access/case/closure is unavailable, never passed. Windows11 x64/WSL2/Ubuntu24.04 amd64 remains a proposed initial tuple, not an observed baseline.

## 4. Diagrams

- [ER model](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/er-model.html)
- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/sequence-diagram.html)
- [Component dependencies](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/component-dependency.html)

## 5. Shared contracts

### 5.1 sc1: WSL environment and installation binding

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s6`, `s7`, `s8`

**Purpose:** The common immutable environment selection consumed by every later Story. A per-Windows-user profile binds one registered distribution and explicit non-root Linux user to one private Linux installation identity. Profile generations never redirect admitted operations. Registry/OS observations are version-gated and verified during preflight; a name alone is not authority. Separate verified selection from enrolled installation. S1 explicit enrollment reserves a private installation anchor without requiring installed payload or a daemon. Host generation publication is atomic after the Linux anchor is durable; interrupted enrollment is inspectable/recoverable by its id, never inferred absent. The fixed authenticated installer bootstrap and its release-owned Linux runtime are verified before this operation; callers cannot supply executable paths. Enrollment is not daemon installation or production execution.

**Interface sketch (type-level):**

```
interface WslSelectionV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly generation: number;
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly registrationIdentity: string;
 readonly linuxUser: string;
 readonly linuxUid: number;
 readonly linuxHome: string;
 readonly filesystemPolicy: 'wsl-linux';
}
interface WslBindingV1 extends WslSelectionV1 {
 readonly installationId: string;
 readonly stateRoot: string;
}
type WslContextRefV1 =
 | { readonly kind: 'selection'; readonly selection: WslSelectionV1 }
 | { readonly kind: 'enrolled'; readonly binding: WslBindingV1 };
interface WslEnvironmentObservation {
 readonly hostBuild: string;
 readonly hostArch: 'x64';
 readonly wslVersion: string;
 readonly distributionMode: 2;
 readonly kernelRelease: string;
 readonly distributionRelease: string;
 readonly bootId: string;
 readonly linuxArch: 'x64';
 readonly filesystemType: string;
 readonly capabilityProfile: string;
}
interface WslEnrollmentIntentV1 {
 readonly version: 1;
 readonly enrollmentId: string;
 readonly selection: WslSelectionV1;
 readonly bootstrapArtifactDigest: string;
 readonly installationPurpose: 'qualification' | 'production';
}
declare function enrollWslSelection(intent: WslEnrollmentIntentV1, signal: AbortSignal): Promise<WslBindingV1>;
```

**Assumptions cited:** [[c1]] [[c15]]

### 5.2 sc2: Runtime, release provenance and qualification identity

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s6`, `s7`, `s8`

**Purpose:** One Linux runtime/release/target vocabulary and one evidence envelope, owned at the common ancestor so earlier Stories can emit evidence before S8 aggregates it. Linux target compatibility and Windows/WSL deployment qualification are distinct. New fields/version changes require coordinated Node/JVM/launcher compatibility checks. Immutable payload subject covers source/tree/lock, archive, manifest, owned runtime/npm, native/helper/build bytes, protocol schemas and admission-policy bytes. External signatures, grants, run evidence, approval snapshots and delivery ledger records are separately hashed authorization/evidence envelopes, not inputs to their own subject. No public-enabled flag is edited after measurement. S1 verifies signatures and distinct domain/key roles plus independent sequence/revocation floors; a digest/reference or actorsClosed assertion alone is never authority. Installer authority permits only fixed preflight/enrollment/status/install/recovery control, not application traffic. Qualification grants admit the actual packaged guarded product paths only inside matching private qualification installations/fixtures; activation grants admit production only after the release owner verifies a published delivery receipt for the exact measured subject and compatible live environment. WSL evidence/grant verification is explicit new work, not a relaxation of the native/full-system Linux verifier or Darwin promotion script.

**Interface sketch (type-level):**

```
interface WslReleaseIdentityV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly sourceCommit: string;
 readonly linuxTarget: 'linux-x64';
 readonly nodeVersion: '22.22.1';
 readonly manifestDigest: string;
 readonly archiveDigest: string;
 readonly runtimeDigest: string;
 readonly nativeFingerprint: string;
 readonly qualificationProfile: string;
}
interface WslEvidenceV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly environmentFingerprint: string;
 readonly artifactFingerprint: string;
 readonly suite: string;
 readonly result: 'pass' | 'fail' | 'unavailable';
 readonly logDigest: string;
 readonly actorsClosed: boolean;
}
interface WslQualificationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-qualification-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly harnessFingerprint: string;
 readonly installationId: string;
 readonly fixtureNamespaceDigest: string;
 readonly admissionPolicyDigest: string;
 readonly sequence: number;
}
interface WslActivationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-activation-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly admissionPolicyDigest: string;
 readonly deliveryReceiptDigest: string;
 readonly sequence: number;
}
type WslAdmissionRefV1 =
 | { readonly role: 'installer'; readonly authenticatedArtifactDigest: string }
 | { readonly role: 'qualification'; readonly signedGrantDigest: string }
 | { readonly role: 'production'; readonly signedGrantDigest: string };
```

**Assumptions cited:** [[c5]] [[c9]] [[c15]]

### 5.3 sc3: Linux actor and operation lifetime

**Owner Story:** `s2`
**Consumed by:** `s3`, `s4`, `s5`, `s6`, `s7`, `s8`

**Purpose:** Retain Linux kernel capabilities for daemon/supervisor work, with context and boot binding, and distinguish them from the Windows gateway handle. Existing captureStopTarget and managed launch/subreaper guarantees are reused and qualified. An unresolved close cannot be turned into a successful stop or a fresh store owner. Bootstrap scopes retain exact selection/UID/boot/incarnation without inventing an installation id and never grant store access; enrolled actor scopes require the full binding. Request/gateway scope, transaction/updater scope and persistent installation-supervisor scope are distinct. Startup is captured durably before grant. After readiness, S5 durably records the selected actor/intent and pending ownership commit; S2 native COMMIT acknowledgement and durable committed receipt establish persistent ownership before publishing successful sc6 outcome. The retained supervisor remains accountable for the daemon and descendants. Host EOF drains only request-owned work after commit; before/around commit, the transaction continues under its retained supervisor or remains fenced, never guessed detached/dead. Source maps to existing SourceNativeActor.commit/host.settled without changing source journal V1: its current internal outcome can precede settle, but sc6 success waits for COMMIT and the additional operation ledger. The new Linux managed lane must deliver the same observable guarantees. Reconnect cannot transfer peer-bound leases.

**Interface sketch (type-level):**

```
interface WslActorRefV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly bootId: string;
 readonly linuxPid: number;
 readonly incarnation: string;
 readonly role: 'daemon' | 'gateway' | 'supervisor' | 'worker';
}
interface WslBootstrapActorRefV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly selectionDigest: string;
 readonly linuxUid: number;
 readonly bootId: string;
 readonly linuxPid: number;
 readonly incarnation: string;
 readonly role: 'gateway' | 'supervisor' | 'worker';
}
interface WslOperationLifetime {
 readonly operationId: string;
 readonly owner: WslActorRefV1 | WslBootstrapActorRefV1;
 readonly scope: 'bootstrap' | 'request' | 'transaction' | 'installation';
 readonly closeState: 'open' | 'closing' | 'closed' | 'unresolved';
 readonly recoveryReference?: string | undefined;
}
interface WslOwnershipCommitV1 {
 readonly version: 1;
 readonly operationId: string;
 readonly installationId: string;
 readonly daemon: WslActorRefV1;
 readonly supervisor: WslActorRefV1;
 readonly durableIntentDigest: string;
 readonly state: 'pending' | 'committed' | 'unresolved';
 readonly recoveryReference?: string | undefined;
}
interface WslRetainedLifetime {
 readonly snapshot: WslOperationLifetime;
 cancel(reason: 'caller' | 'eof' | 'deadline'): Promise<WslOperationLifetime>;
 awaitClosed(): Promise<WslOperationLifetime>;
}
declare function commitWslInstallationOwner(operationId: string, intentDigest: string): Promise<WslOwnershipCommitV1>;
```

**Assumptions cited:** [[c15]]

### 5.4 sc4: Host gateway and local IPC session

**Owner Story:** `s3`
**Consumed by:** `s4`, `s5`, `s6`, `s7`, `s8`

**Purpose:** Common host adapter/bootstrap/session contract for Node, JVM and launchers. Explicit argv selects system wsl.exe, distribution, user and fixed verified bootstrap. A bounded control preface attests expected binding/release/boot and version before daemon traffic; retained private pipes carry existing RPC/stream bytes. MCP and interactive CLI get separately framed launch modes with clean public stdout. Owner-sensitive commands run under a retained Linux supervisor; host-supplied PID/SID fields never become daemon peer identity. S3 owns this operational port, fixed host launch/bootstrap, exact wire codecs, Node/JVM schema assets and golden vectors. The open request and hello/failure each use a 4-byte big-endian byte length and strict canonical UTF-8 JSON, maximum 65536 bytes; nonce is 32 cryptographically random bytes as lowercase hex. Validate mode/context/UID/boot/executor/capabilities before admitting channel writes. Selection control admits read-only pre-install status only; enrolled control admits fixed S5 commands through authenticated installer/controller without requiring daemon/socket/selected application release. RPC requires enrolled application admission plus live retained daemon peer before hello/data. MCP/terminal require enrolled application admission for their exact packaged entry; later daemon connections independently verify the live peer before protected IPC. Private framing never enters public MCP stdout. Logical factory is implemented through qualified native host launchers/IDE runtime adapters, never ambient Windows Node. The Socket-based existing client seam is adapted internally only after admission; public daemon methods stay unchanged.

**Interface sketch (type-level):**

```
type WslGatewayMode = 'rpc' | 'mcp' | 'terminal' | 'control';
type WslGatewayFailureCode =
 | 'wsl-unavailable' | 'wrong-context' | 'unqualified' | 'upgrade-required'
 | 'disconnected' | 'ownership-unresolved' | 'terminal-required'
 | 'protocol-invalid' | 'recovery-required' | 'busy' | 'installation-absent';
type WslGatewayCause =
 | 'version-unsupported' | 'unsafe-storage' | 'runtime-mismatch'
 | 'peer-mismatch' | 'grant-invalid' | 'frame-invalid' | 'capability-missing'
 | 'context-changed' | 'transaction-pending' | 'lane-switch-unsupported'
 | 'terminal-unavailable' | 'deadline' | 'end-of-stream';
interface WslOpenRequestV1 {
 readonly version: 1;
 readonly requestNonce: string;
 readonly context: WslContextRefV1;
 readonly mode: WslGatewayMode;
 readonly admission: WslAdmissionRefV1;
 readonly requiredCapabilities: readonly string[];
}
interface WslGatewayHelloV1 {
 readonly version: 1;
 readonly requestNonce: string;
 readonly context: WslContextRefV1;
 readonly linuxUid: number;
 readonly bootId: string;
 readonly executorFingerprint: string;
 readonly mode: WslGatewayMode;
 readonly authority: 'installer' | 'controller' | 'application';
 readonly capabilities: readonly string[];
}
interface WslGatewayFailureV1 {
 readonly version: 1;
 readonly code: WslGatewayFailureCode;
 readonly cause?: WslGatewayCause | undefined;
 readonly requestWritten: boolean;
 readonly operationId?: string | undefined;
}
interface WslGatewayError extends Error {
 readonly failure: WslGatewayFailureV1;
}
type WslAdmissionFrameV1 =
 | { readonly kind: 'hello'; readonly hello: WslGatewayHelloV1 }
 | { readonly kind: 'failure'; readonly failure: WslGatewayFailureV1 };
type WslTerminalFrameV1 =
 | { readonly version: 1; readonly kind: 'data'; readonly bytesBase64: string }
 | { readonly version: 1; readonly kind: 'resize'; readonly columns: number; readonly rows: number }
 | { readonly version: 1; readonly kind: 'signal'; readonly signal: 'SIGINT' | 'SIGTERM' }
 | { readonly version: 1; readonly kind: 'eof' }
 | { readonly version: 1; readonly kind: 'exit'; readonly exitCode: number | null; readonly signalNumber: number | null };
interface WslByteChannel {
 readonly incoming: AsyncIterable<Uint8Array>;
 write(bytes: Uint8Array): Promise<void>;
 endInput(): Promise<void>;
}
interface WslTransportSession {
 readonly hello: WslGatewayHelloV1;
 readonly lifetime: WslRetainedLifetime;
 readonly channel: WslByteChannel;
 close(reason: 'caller' | 'eof' | 'deadline'): Promise<WslOperationLifetime>;
 awaitClosed(): Promise<WslOperationLifetime>;
}
declare function openWslSession(request: WslOpenRequestV1, signal: AbortSignal): Promise<WslTransportSession>;
```

**Assumptions cited:** [[c15]] [[c16]]

### 5.5 sc5: Repository identity and client path translation

**Owner Story:** `s4`
**Consumed by:** `s5`, `s6`, `s7`, `s8`

**Purpose:** Bind repository operations to a canonical Linux path and selected environment. Windows UNC and remote-IDE locators are display/transport locators, not independent registry identities. The Linux daemon validates realpath/filesystem/registry membership; no generic recursive replacement of arbitrary RPC strings is allowed. Only explicitly declared path fields cross adapters; file links map back for presentation.

**Interface sketch (type-level):**

```
interface WslRepoLocationV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly installationId: string;
 readonly linuxCanonicalPath: string;
 readonly windowsLocator?: string | undefined;
 readonly ideLocator?: string | undefined;
}
interface WslWorkloadCapabilityV1 {
 readonly name: string;
 readonly state: 'qualified' | 'unavailable' | 'failed';
 readonly evidenceReference: string;
}
```

**Assumptions cited:** [[c15]]

### 5.6 sc6: Installation control and durable outcome

**Owner Story:** `s5`
**Consumed by:** `s6`, `s7`, `s8`

**Purpose:** One existing authenticated Linux source/managed controller owns activation, update, rollback and recovery; Windows profile is routing only and cannot select an unqualified Linux release. Native clients and WSL entry points consume identical durable outcomes and preserve running/stopped intent. The source and managed delivery lanes remain explicit; candidate compatibility is requalified for WSL. S5 is sole producer of authoritative read-only status, correlated fixed mutation requests, exact durable outcomes and historical operation inspection. Absence is a positive current owned observation from trusted bootstrap/controller; timeout, inaccessible/corrupt/partial enrollment, unresolved transaction or unsupported runtime never yields absent. Running intent is not observed state; unknown intent is omitted in refusal/recovery outcomes rather than fabricated. Mutations require S1 enrollment, even before payload install. Before effects, an installation-owned private operation ledger durably reserves operation UUID plus origin generation/command/canonical input digest; terminal result is recorded there before reply. Keep immutable results or non-replay tombstones for installation lifetime, including across later operations, update/restart and default uninstall; no automatic age eviction. Same id/input joins/inspects, different input refuses. Queries use current verified binding plus target generation/digest, checked against retained installation history; they do not inherit old session capabilities. Missing receipt is not proof that effects did not occur. Source journal V1 remains unchanged; this additional S5 ledger/index is explicit new Linux-owned state, not current last-outcome reuse.

**Interface sketch (type-level):**

```
type WslControlCommand = 'install' | 'start' | 'status' | 'stop' | 'restart' | 'update' | 'rollback' | 'recover' | 'uninstall' | 'inspect-operation';
type WslMutationCommand = Exclude<WslControlCommand, 'status' | 'inspect-operation'>;
interface WslReleaseCoordinateV1 {
 readonly lane: 'source' | 'managed';
 readonly authenticatedArtifactDigest: string;
 readonly admission: WslAdmissionRefV1;
}
type WslMutationInputV1 =
 | { readonly command: 'install' | 'update'; readonly release: WslReleaseCoordinateV1 }
 | { readonly command: 'rollback'; readonly retainedReleaseFingerprint: string }
 | { readonly command: 'start' | 'stop' | 'restart' | 'recover' | 'uninstall' };
interface WslMutationRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly binding: WslBindingV1;
 readonly operationId: string;
 readonly input: WslMutationInputV1;
}
interface WslStatusRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly command: 'status';
 readonly context: WslContextRefV1;
}
type WslStatusResultV1 =
 | { readonly state: 'observed'; readonly installation: 'absent'; readonly context: WslContextRefV1; readonly observationDigest: string }
 | { readonly state: 'observed'; readonly installation: 'present'; readonly binding: WslBindingV1; readonly observedDaemon: 'running' | 'stopped'; readonly runningIntent: 'running' | 'stopped'; readonly activeReleaseFingerprint: string; readonly observationDigest: string }
 | { readonly state: 'unavailable' | 'recovery-required'; readonly context: WslContextRefV1; readonly diagnosticCode: WslGatewayFailureCode; readonly cause?: WslGatewayCause | undefined; readonly operationId?: string | undefined };
interface WslControlOutcomeV1 {
 readonly version: 1;
 readonly operationId: string;
 readonly installationId: string;
 readonly bindingGeneration: number;
 readonly inputDigest: string;
 readonly command: WslMutationCommand;
 readonly state: 'succeeded' | 'refused' | 'recovery-required';
 readonly runningIntent?: 'running' | 'stopped' | undefined;
 readonly activeReleaseFingerprint?: string | undefined;
 readonly actorClosure: 'confirmed' | 'unresolved';
 readonly persistentOwnerCommitDigest?: string | undefined;
 readonly diagnostic?: { readonly code: WslGatewayFailureCode; readonly cause?: WslGatewayCause | undefined } | undefined;
 readonly durableOutcomeReference: string;
}
interface WslInspectOperationRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly command: 'inspect-operation';
 readonly binding: WslBindingV1;
 readonly targetOperationId: string;
 readonly targetInputDigest: string;
 readonly targetBindingGeneration: number;
}
type WslOperationInspectionV1 =
 | { readonly state: 'completed'; readonly outcome: WslControlOutcomeV1 }
 | { readonly state: 'pending'; readonly operationId: string; readonly inputDigest: string; readonly recoveryReference: string }
 | { readonly state: 'not-recorded'; readonly operationId: string; readonly retryPermitted: false }
 | { readonly state: 'unavailable' | 'context-mismatch' | 'input-mismatch'; readonly operationId: string; readonly retryPermitted: false };
type WslControlRequestV1 = WslMutationRequestV1 | WslStatusRequestV1 | WslInspectOperationRequestV1;
type WslControlResponseV1 =
 | { readonly version: 1; readonly requestId: string; readonly command: 'status'; readonly result: WslStatusResultV1 }
 | { readonly version: 1; readonly requestId: string; readonly command: 'inspect-operation'; readonly result: WslOperationInspectionV1 }
 | { readonly version: 1; readonly requestId: string; readonly command: WslMutationCommand; readonly result: WslControlOutcomeV1 };
```

**Assumptions cited:** [[c7]] [[c9]] [[c15]]

### 5.7 sc7: Qualified delivery and cleanup-contract handoff

**Owner Story:** `s8`

**Purpose:** External handoff to the existing cleanup work, after all eight delivery Stories validate and their human approvals are recorded. It names exact lifecycle/IPC/packaging and client evidence and an explicit unresolved/resolved reconciliation of the native-Windows/NTFS text. It is never a destructive-filesystem authorization. S8 owns a separate append-only Linux release-control delivery ledger, not a new generic workflow artifact or approval callback. BUILD approval may complete Story/Epic under current workflow rules; neither completion nor any bool in a preview authorizes delivery, production activation or T7 admission. A release operator explicitly runs the tracked S8 finalizer after all current BUILD approvals; it verifies exact approvals/ranges/unchanged measured bytes/native case/closure evidence and publishes immutable handoff+index+receipt under one idempotent delivery-id transaction. Fsync files and publish the receipt last; any failure retains pending/recovery state and downstream gates refuse until a readable hash-consistent published receipt exists. Delivery status is separately visible/queryable. The finalizer has no approval or production signing key and cannot invoke unavailable review endpoints. Existing release owner independently validates receipt/evidence and signs external sc2 activation authority; S5/S1 verify that authority without depending on S8 code, preserving the Story DAG. No approved BUILD payload/attachment is edited to publish the receipt. T7 still requires its own governed contract revision and mutation qualification.

**Interface sketch (type-level):**

```
interface WslDeliveryHandoffV1 {
 readonly version: 1;
 readonly epicHash: string;
 readonly sourceCommits: readonly string[];
 readonly deploymentProfile: string;
 readonly evidenceReferences: readonly string[];
 readonly lifecycleQualified: boolean;
 readonly ipcQualified: boolean;
 readonly packagingQualified: boolean;
 readonly cleanupContractState: 'requires-governed-revision' | 'revised-and-approved';
 readonly cleanupArtifactReferences: readonly string[];
 readonly destructiveCleanupQualified: false;
}
interface WslDeliveryReceiptV1 {
 readonly version: 1;
 readonly domain: 'wsl-delivery-v1';
 readonly deliveryId: string;
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly requiredCaseSetDigest: string;
 readonly evidenceIndexDigest: string;
 readonly buildApprovalSnapshotDigest: string;
 readonly handoffDigest: string;
 readonly state: 'published';
}
type WslDeliveryStatusV1 =
 | { readonly state: 'preview' | 'pending-approvals' | 'finalizing' | 'recovery-required'; readonly deliveryId: string; readonly subjectDigest: string }
 | { readonly state: 'published'; readonly receipt: WslDeliveryReceiptV1 };
declare function inspectWslDelivery(deliveryId: string): Promise<WslDeliveryStatusV1>;
declare function finalizeWslDelivery(deliveryId: string): Promise<WslDeliveryStatusV1>;
```

**Assumptions cited:** [[c4]] [[c15]]

## 6. Story boundaries

### 6.1 Story STORY-b96c401021db48d8-s1

**Owns:** `sc1`, `sc2`

WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation.

### 6.2 Story STORY-b96c401021db48d8-s2

**Owns:** `sc3`
**Depends on:** `sc1`, `sc2`

Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering.

### 6.3 Story STORY-b96c401021db48d8-s3

**Owns:** `sc4`
**Depends on:** `sc1`, `sc2`, `sc3`

Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission.

### 6.4 Story STORY-b96c401021db48d8-s4

**Owns:** `sc5`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization.

### 6.5 Story STORY-b96c401021db48d8-s5

**Owns:** `sc6`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`

Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private.

### 6.6 Story STORY-b96c401021db48d8-s6

**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`

Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.

### 6.7 Story STORY-b96c401021db48d8-s7

**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`

JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.

### 6.8 Story STORY-b96c401021db48d8-s8

**Owns:** `sc7`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`

Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key.

## 7. Non-functional targets

- **Performance:** Proposed budgets, to be measured on the declared baseline: gateway preflight/control hello completes within 15 s for a running distribution and 120 s for a stopped distribution. Application request deadlines retain the existing per-method contract; no new global timeout truncates long workflows. The control preface is at most 64 KiB; data frames preserve the existing negotiated IPC lane limits (currently 16 MiB per frame/in-flight, 64 pending) with explicit backpressure and no unbounded relay queues. Benchmark warm persistent-lane throughput/latency against direct Unix IPC and record actual spawn/first-request time; budgets do not imply observed performance.
- **Security:** Least-privilege explicit WSL user and private Windows/Linux profile anchors; fixed verified bootstrap and owned runtime; exact registration/installation/boot binding; peer credentials from live Linux handles; no TCP listener or credential-copy shortcut. Cross-user, wrong-distribution, replaced-environment, path alias/symlink, framing spoof and downgrade tests are mandatory. Windows launcher exit never authorizes Linux work completion; ambiguous ownership remains fenced. A controlling Windows user/administrator is outside the privilege-isolation threat model, while wrong-context and accidental replacement remain detectable. Fixed bootstrap authority can inspect/enroll/control but never act as application authority. Qualification and production grants are distinct verified roles; a decoded ref is not a signature capability. Error/wire schemas are shared and strict. S8 finalizer has no approval/production key; workflow completion alone never admits a deployment.
- **Observability:** Bounded versioned diagnostics correlate profile/generation, installation, boot/incarnation, admission role, requestId versus mutation operationId/inputDigest and deliveryId/status. Use one shared failure registry; intent, observed status, workflow approval and published delivery are separate facts. Expose pending/recovery and exact unavailable native cases without secrets, credential data or false empty/absent success.
- **Durability:** S1 enrollment commits Linux anchor before host generation, with explicit interrupted-enrollment recovery. S5 reserves operation identity before effects, retains immutable outcomes/tombstones and joins persistent-owner commit before success; source journal V1 semantics are preserved. S8 immutable delivery index/handoff is fsynced/read back and receipt published last under exclusive journal. No promotion edit changes measured bytes. Drift invalidates exact evidence; receipts/grants use separate signature domains/floors. Ambiguous ownership/publication never becomes completed delivery or replay permission.

## 8. Rollout

**A — environment and admission**

**Stories:** `s1`

Record actual native baseline, define separate selection/enrollment, fixed authenticated installer/bootstrap runtime and exact immutable execution/policy subject plus distinct grant verification. Full candidate execution remains isolated; no public execution without production grant. Exact Windows/WSL tuple is currently unverified.

**Backward compat:** Keep installed Linux/macOS runtime/source guards and distinct release domains. Explicit enrollment reserves an empty anchor without requiring a daemon; interrupted/legacy/unknown namespace is recovery, not absent. No measured public-enabled flag or environment bypass.

**B — retained lifetimes and transport**

**Stories:** `s2`, `s3`

Land selection-bound bootstrap capabilities and enrolled request/transaction/installation lifetimes before the shared gateway. Qualify mode/state admission, factory/close semantics, exact framing/error registry and independent Node/JVM vectors. Control can status/install/recover without a live daemon; application RPC still requires its actual peer.

**Backward compat:** Public daemon methods, streaming, limits and per-method deadlines remain. ActorClosure in sc6 denotes settled request/transaction scope; a running persistent daemon instead requires committed ownership proof, not a false exit claim. Stop/uninstall require actual daemon and descendant closure.

**C — backend and transactional control**

**Stories:** `s4`, `s5`

Qualify Linux filesystem workload and candidate guarded entry paths, then implement lane-bound Linux installer/controller, verified status, operation ledger/inspection and persistent commit-before-sc6-success. Linux managed activation and WSL-specific promotion verification are explicit missing implementations.

**Backward compat:** Preserve source journal V1 and Darwin/native Linux target gates. Add S5 operation ledger rather than replacing source last-outcome semantics. Retain stores/configuration, stopped intent, current compatibility/trust floors and bounded guarded recovery. Fixture-scoped grants never authorize production.

**D — both current IDE branches**

**Stories:** `s6`, `s7`

Consume the exact same factory, error/wire/status/query contracts from S1–S5 for terminal/MCP/VS Code and JetBrains. Qualify packaged Windows-host/remote-WSL journeys and truthful setup/reconnect/disposal.

**Backward compat:** No ambient Windows daemon Node, fake positive absence or independent client protocol. Context changes invalidate new admission and callbacks; old lease authority is not reparented. Existing Linux/macOS dispatch stays qualified and tested.

**E — publish delivery then activate**

**Stories:** `s8`

Run complete native exact-subject suite and produce preview during build; wait for real current human BUILD approvals, then explicit release-operator finalization publishes the S8 delivery receipt. Existing workflow completion may precede publication; downstream gates require published receipt. Release owner then signs external production activation for unchanged measured payload/policy.

**Backward compat:** No generic lifecycle hook/hold or approved BUILD payload mutation. Failure/restart retains pending/recovery delivery status and supports idempotent retry. T7 needs published prerequisite evidence plus separately governed cleanup revision and its own destructive qualification; preserve historical T6/rangeBase.

**Ordering rationale:** Keep approved eight-Story DAG unchanged: S1 precedes S2, S2 precedes S3, then S4/S5; S6/S7 are independent consumers of common earlier contracts; S8 only aggregates and publishes. S1 defines generic signed activation-envelope verification without consuming S8 types/code; existing release owner independently verifies S8 receipt before granting authority, so no backwards Story dependency is introduced. Revised HLD requires human approval before regenerating stale LLDs; every later plan/build repeats actual earlier-implementation impact analysis.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Bootstrap and candidate authority confusion | A live-daemon prerequisite blocks setup; an overly broad qualification/installer exception could admit production application work or create self-referential evidence. | Mode/state table and selection-bound bootstrap lifetime; installer-only fixed controls; signed isolated qualification versus production activation roles; immutable execution/policy subject excluding external envelopes. Prove stopped/fresh/recovery and actual packaged candidate paths with production denied, then no-byte-change activation with wrong-role/drift negatives. |
| Ownership, status and uncertain mutations | EOF around persistent commit, last-outcome-only lookup, false absent status or mismatched Node/JVM frames can lose ownership or repeat effects. | Exact shared port/wire/error/read-side schemas; durable operation reservation/history/tombstones; source settle/COMMIT before sc6 success; kill at every handoff/publication boundary; subsequent-operation and restart lookup tests; unavailable/unknown never permits reinstall or replay. |
| Native proof and post-approval delivery publication | Native environment is unverified, and current BUILD approval can complete lifecycle units before S8 final publication. | Actual Windows/WSL full suite and exact case/closure inventory; separate delivery ledger/status with receipt-last atomic publication after approval snapshot; real completion-path fixtures distinguish workflow completion from missing delivery. Missing/failed receipt blocks release/T7. No skipped native case or workflow completion substitutes for proof. |

## 9. Alternatives considered

### 9.1 a1: Per-client WSL gateway with explicit admission and delivery receipts — **CHOSEN**

Private per-client gateway, separate bootstrap/application authority, and immutable evidence with external activation grants.

Each Windows client launches the fixed trusted bootstrap for an explicitly verified WSL selection. Read-only pre-install status and enrolled installer/controller control do not require a running daemon; application RPC does. Installed candidate entry points accept a scoped authenticated qualification grant only in isolated fixture installations, while public execution requires a distinct production activation grant for the same immutable measured payload/policy.

Retained request and installation-supervisor lifetimes have an explicit durable commit boundary. S3 owns the transport factory, wire schemas and failure registry, S5 owns status and historical operation inspection, and both IDEs consume them. Existing workflow BUILD approval/roll-up remains; S8's separate deployment ledger publishes a delivery receipt after current human approvals, and downstream release/T7 gates consume that receipt rather than inferring readiness from Story completion.

**Pros:**
- Control can install/start/recover without weakening daemon RPC peer authentication.
- Qualification executes actual guarded packaged paths while production remains denied; promotion changes signed external authority rather than measured executable bytes.
- No additional Windows background service or generic workflow approval hook is required; shared schemas eliminate independent Node/JVM protocol variants.

**Cons:**
- The fixed bootstrap, two authenticated grant roles and new S8 deployment ledger require explicit adversarial/native coverage.
- Per-client WSL invocation and bounded framing still require measured startup/throughput and PTY qualification in both host runtimes.

**Cost estimate:** L

### 9.2 a2: Per-user Windows relay service with a WSL controller

A separately installed host service owns multiplexed client access and WSL bootstrap/control.

A per-user Windows service authenticates local clients and multiplexes them into WSL. It must implement the same separate bootstrap, controller and application authority plus typed status, operation inspection and production/candidate isolation.

The service has its own installed runtime, update and recovery ownership alongside the Linux controller. A host failure affects all clients, so recovery must preserve independent request lifetimes while retaining one Linux store owner. Delivery receipts still remain separate from workflow approval.

**Pros:**
- A shared relay can amortize WSL startup cost across simultaneous clients.
- Host access can use one per-user local endpoint and a dedicated process owner.

**Cons:**
- Adds another long-lived runtime, installer and recovery failure domain without removing any of the seven required corrections.
- Multiplexed lifetime and uncertain-write isolation is more complex than retained private per-client pipes.

**Cost estimate:** L

**Rejected because:** Adds host service lifecycle and multiplexed ownership gaps without resolving native evidence prerequisites.

### 9.3 a3: Authenticated loopback WSL gateway

A local network listener exposes explicitly authenticated WSL controller and application channels.

A discoverable local network endpoint carries authenticated control and application sessions bound to the selected WSL installation. It still needs non-daemon bootstrap control, immutable grants and exact live context checks; loopback reachability is not identity.

Node and JVM clients share network codecs and credentials rather than inherited private pipes. Qualification additionally covers WSL networking mode, exposure, replay and credential rotation, while Linux retained actor and store authority remain unchanged.

**Pros:**
- Node/JVM have established network byte-stream APIs.
- A persistent listener avoids a WSL process launch for each client session.

**Cons:**
- Requires a new authenticated principal/credential and exposure model for existing owner-sensitive Unix IPC.
- Creates stale endpoint, unintended exposure and networking-mode qualification cases that private stdio avoids.

**Cost estimate:** L

**Rejected because:** Adds network identity/exposure scope and weakens reuse of Unix owner authority.

## 10. References

- **[[c1]]** `stakeholder` `User instruction: yes, start the full windows build; earlier Windows VM/components availability.` — "yes, start the full windows build"
- **[[c4]]** `doc` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/PLAN.md:94` — "Begin only when native Windows daemon lifecycle, IPC and packaging support is delivered."
- **[[c5]]** `doc` `docs/standalone/use-daemon-owned-node-runtime-predictable-E20261120175ab0d1/S001/LLD.md:72` — "unknown targets including Windows fail explicitly rather than select system Node"
- **[[c6]]** `convention` `AGENTS.md`
- **[[c7]]** `doc` `docs/standalone/enable-managed-daemon-lifecycle-macos-install-E202611115d5478c6/S001/LLD.md`
- **[[c9]]** `doc` `docs/epics/ship-signed-linux-x86-64-daemon-E2026111656343cf2/DEF.md:64` — "Linux x86-64 only for new signed artifacts. Preserve Linux ARM source checkout and code sync."
- **[[c15]]** `stakeholder` `.insrc/artifacts/DEF-b96c401021db48d8.feedback.jsonl` — "Windows implementation relies on WSL being installed and available. The daemon runs within the WSL environment, hence the simulation should use WSL not direct windows filesystem."
- **[[c16]]** `code` `src/shared/ipc-client.ts`
- **[[c20]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c21]]** `analyze-bundle` `s1`
- **[[c22]]** `code` `src/shared/source-routing.ts`
- **[[c23]]** `code` `src/shared/owned-node-runtime.ts`
- **[[c24]]** `code` `src/shared/daemon-process-client.ts`
- **[[c25]]** `code` `src/daemon/server.ts`
- **[[c26]]** `code` `src/shared/ipc-client.ts`
- **[[c27]]** `code` `.github/workflows/daemon-linux-candidate.yml`
- **[[c28]]** `code` `.github/workflows/daemon-promotion.yml`
- **[[c29]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/CROSS-REVIEW.md`
- **[[c30]]** `code` `src/shared/source-actor-client.ts`
- **[[c31]]** `code` `src/daemon/source-transaction-host.ts`
- **[[c32]]** `code` `src/workflow/gates.ts`
- **[[c33]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c34]]** `code` `src/workflow/team/signoff.ts`
- **[[c35]]** `code` `scripts/linux-daemon-qualification.mjs`
- **[[c36]]** `code` `scripts/promote-daemon-candidate.mjs`
- **[[c37]]** `code` `scripts/linux-daemon-signing-ledger.mjs`
- **[[c38]]** `analyze-bundle` `s1`
