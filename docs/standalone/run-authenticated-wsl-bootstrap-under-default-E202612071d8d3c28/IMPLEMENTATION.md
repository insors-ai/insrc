# Native bootstrap policy compatibility correction

The existing authenticated Windows root now performs its fixed observation flow
as compiled C# code. It uses the existing retained inventory verifier and Windows
job owner, launches only the measured observer and fixed system WSL executable,
streams the authenticated Linux probe bytes, and verifies exact before/after
Windows frames. PowerShell execution policy remains unchanged.

| Owner → dependency | Lifetime and authority |
| --- | --- |
| Native root → one native worker | The worker waits for assignment to the parent's kill-on-close job before authentication or probe work. The parent charges startup and bounds the entire operation. |
| Worker → retained signed assets | Actual RSA verification, immutable inventory digest/purpose/lane and retained no-follow handles precede dispatch. Rechecks bracket the observation. |
| Worker → one observer and at most one WSL client | Explicit distro/account, scrubbed environments, bounded UTF-8 readers/writes and exact LF controls. Direct probes and assets close before positive output; the parent additionally confirms its Windows job empty. |
| Linux probe → independent context helper | Existing nonce, native token/registration/backing and selected Linux namespace/root/credential checks remain required. Existing socket/peer-pidfd/flock/fsync/no-follow/process preflight behavior is unchanged. |

The observe-v1 arguments/result fields and public sc1/sc2 contracts remain the
same. Compatibility PowerShell files retain their filenames and inventory coverage,
but the native entrypoint does not execute them. No PowerShell SDK/runtime is
required by the root; it contains no script-text evaluator or policy override.
Executable launches remain subject to normal OS application controls.

The complete signed development fixture now requires successful native preflight
under default and explicit Restricted process policy, and refuses tampered assets,
invalid signatures, wrong purpose/lane and mismatched Linux context. Current Windows
and Linux fixture cleanup is verified. Test authority is ephemeral and synthetic;
it cannot qualify a release or authorize application execution. The broader native
fault matrix, owned-runtime qualification, enrollment and production activation
remain the owning S1/later-Story tasks. Cumulative S1 BUILD approval stays deferred.


Final native verification completed the full signed preflight in 6227ms under
unchanged default policy, 648ms under explicit Restricted process policy and
703ms under the 15-second warm budget. An authentication stall refused in
10783ms. Tampered assets, invalid signatures, wrong purpose/lane and wrong Linux
context all refused. Both fixture roots were removed and all five policy scopes
remained Undefined. Node independently verified the RSA signature and strictly
decoded all three Windows/Linux observations. All 32 focused source cases passed
with no skips/cancellations and confirmed coordinator cleanup. Evidence is under
`evidence/native-default-policy-proof.json` and `evidence/source-validation.json`.
