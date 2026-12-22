# Gated structured Q&A rollout handoff

Status: final qualification and human BUILD approval complete. Daemon git-sync/build/restart and actual user-profile overlay installation are verified. The exact installed offline helper is prepared; real migration and production readback remain pending. See ROLLOUT-OPERATIONS.json for the current operational receipt and exact script path.

## 1. Freeze and human approval

Accepted exception: ISSUE-7b2ae9c9532c9c36 is approved with its fix explicitly deferred. On 2026-12-22 the user overrode only the existing S004 dark ER attribute-text readability finding; see `T19-ER-CONTRAST-OVERRIDE.json`. The defect remains present. This does not waive functional Q&A, migration, native runtime, source/payload integrity, current performance or final human BUILD gates.

Finish the required case inventory, exact Code-host native matrix, installed GUI replay, browser/reference timings, crash/concurrency coverage and critical self-review. Retain every original result, including failed or cancelled history. Current measurements must meet their targets; the historical S004503.7627ms waiver is not applied to new runs.

Use the existing `createQaReleaseCandidate` in `vscode-plugin/src/chat/qa-release-files.ts`. Its product inventory includes complete source/build/test/generator inputs; its application inventory includes every installed file and `.vsixmanifest`. Only the two exact inert envelope files are excluded. Package inputs must match before/after packaging and the final installed payload. Proof files live in a private retained directory, within the512file/1GiB limit. Copy independently owned proof bytes into `qaReleaseEvidenceRoot(candidate)` and verify them; do not replace original evidence or use hardlinks. Each exact native qualification must reference all seven required proof kinds. Qualify only the actually measured platform/architecture/Code/Node/model/effort/permission tuples; a manual permission-denial probe does not qualify manual-mode Q&A authoring.

Before approval, `verifyQaReleaseCandidate(candidate, {payload, sources, evidence})` must return true and all current proof hashes must match. Persist the deterministic candidate envelope and record its SHA256 in the BUILD summary using the exact marker `Qa release candidate SHA256: `. This binding must be in the presented BUILD revision. Do not put a synthetic approval or a future revision number in the catalog.

The agent must call registered `insrc_present` for `BUILD-04c4bdff636fc8b9-s1`, require `presented`, summarize the exact candidate/evidence and ask for artifact-specific approval. Only the user's explicit yes permits registered `insrc_workflow_approve`. Review endpoints remain disabled. No raw IPC/socket approval is permitted.

Any subsequent product/source/generator change invalidates affected qualifications: rebuild, remeasure and rerun before presenting a new BUILD. Documentation of existing results is outside the product input domains and introduces no self-hash cycle.

## 2. Publish and prepare the approval overlay

Publish only actual committed work and record the actual push result before attaching remote links. Preserve unrelated dirty work. Automatic tracker/root routing remains deferred under ISSUE-467db7a3ef5e87a1 and the user's existing workaround; do not manufacture a DEF, issue URL, tracker success or a remote commit containing uncommitted baseline work.

The running daemon must support the frozen `workflow.releaseApproval` read contract in `src/daemon/qa-release-approval.ts`. The older currently installed daemon is not proof of that support. After approval, update it by the user-authorized code-sync path using the exact reviewed source snapshot and verified Node22 toolchain, build and restart, preserving configuration/registry/data. The broken installer is not a prerequisite. Record actual source/build identity and a successful current approval read. Unknown-method, stale revision, bad lifecycle integrity or candidate mismatch stops overlay creation; none authorizes a fallback approval.

Using the frozen existing release functions, obtain the current BUILD binding through read-only daemon IPC:

```js
const reply = await rpc('workflow.releaseApproval', {
  repo: candidate.authorityRepo,
  candidateHash: qaMetadataHash(candidate),
});
if (reply.kind !== 'current') throw Error('Current human BUILD approval unavailable');
const approval = qaReleaseApprovalOverlay(candidate, reply.approval);
```

This reads approval; it does not perform approval. Use `qaReleaseEnvelopeBytes` for both exact `qa-release/candidate.json` and `qa-release/approval.json`. Add them to a separate copy of the qualified VSIX as `extension/qa-release/...`; preserve every original ZIP member and the original outer `extension.vsixmanifest`. Do not recompile, replace generated assets or normalize away an executable. Re-extract the staged VSIX, include its actual installed `.vsixmanifest`, and require the complete application manifest to remain equal to the qualified payload. The outer archive SHA changes because two approved envelopes were added; record both archive hashes. Re-read current approval immediately before installation. If any comparison fails, retain the staged bytes and stop.

## 3. Install and prepare exact offline maintenance

Install only the overlay VSIX whose application manifest still matches the approved candidate. Record Code version/platform, extension path/version, archive hash, complete installed payload hash and the two envelope hashes. Unknown installation metadata or extra files refuse. Do not claim success from the CLI exit status alone. Verify the actual installed tree.

Prepare the installed `out/qa-maintenance.js` using verified Node22.22.1 or newer within Node22. Electron/Code's Node24 is not the maintenance runtime. Preparation is read-only and can happen while this chat is open. Use the actual native home/workspace/profile scopes returned by the host's recovery handoff; enumerate every relevant profile/source queue for that home. Do not guess one globalStorage path or omit other source scopes.

```text
<verified-node22> <exact-installed-extension>/out/qa-maintenance.js
  --mode prepare --operation start
  --home <actual-insrc-home> --workspace <actual-workspace>
  --profile-storage <actual-profile-globalStorage>
  --source-scopes <exact-JSON-array-of-native-source-inputs>
```

Retain the returned executable, args, migrationId/generationId, helperHash and nodeHash. Preparation is not migration. Do not edit the generated operation identities or hashes. The prepared command includes the exact helper/runtime digest and explicit offline confirmation binding.

## 4. Operator offline window

After the human approves this exact BUILD/helper, close every supported VS Code/Claude/Codex/Vibe session for this user, including this chat, and stop relevant user chat writers. Run the prepared command outside those applications in the real native host domain. A new PID namespace is not proof that existing user processes are gone. Do not rename executables, remove locks, steal leases by age or suppress census refusal.

The helper must confirm native quiescence, complete inventories and independent retained backups before source retirement and publication. Active/unknown writers, unsupported metadata, capacity refusal, inaccessible attachments or changed helper/runtime must preserve evidence and refuse. Migration never sends queued messages, continues unknown native sessions or inherits past tool approvals. Record the actual returned publication state and exact IDs. An MCP/tool timeout is not a migration verdict: inspect the retained operation/journal and reconcile that exact operation before retrying.

For interruption, use the same installed helper's `--operation resume` with the existing migration/generation IDs and complete source scopes; regenerate a read-only prepared command to verify hashes. Abort is explicit and only where the helper permits it before irreversible publication. After retirement/publication, use forward recovery. Never overwrite the destination with a schema3 copy, delete unresolved source items, or start another migration to hide an incomplete one.

## 5. Real readback and activation success

Open the actual installed extension only after verified publication. Check generation routing and pinned source identities, every profile's chat/draft/history/decision/attachment counts and content hashes, retained recovery items and independent attachment resolution. Verify explicit queued/uncertain holds, no automatic adapter calls or repeated inputs, unchanged historic decisions/permissions, and no inherited native continuation handle. Exercise explicit resume/skip/cancel/recovery in a newly created controlled chat, preserving the originals. Restart Code and verify the same generation, drafts, holds and completed explicit actions.

Read current daemon BUILD approval and exact installed runtime/model/effort/permission tuples. Supported new authoring must use fresh launch-scoped preparation; unsupported selections continue ordinary chat where safe. Freshness loss after reservation retains recovery and cannot ordinary-rerun. Confirm actual Q&A navigation, monochrome theme icons, focus/typing/IME and visible recovery messages in the real panel. Bind the postinstall observations to actual Code/Node/Electron/platform and installed payload, not a browser substitute.

Only after these checks pass report production activation success. Until then, report the exact completed operational gate and remaining gate. Retain original source custody, immutable decisions, backups, failed histories and proof files; retire evidence only through an explicit recovery disposition. No automatic pruning is authorized while installation/recovery remains unresolved.
