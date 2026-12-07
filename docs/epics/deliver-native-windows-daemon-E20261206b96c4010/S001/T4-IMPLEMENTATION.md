# S1 t4 — Windows selection and registration observation

The implementation adds a fixed read-only Windows observer and its PowerShell
owner interface. It leaves application entry guards, signed packaging and full
native qualification in their planned tasks. No public sc1/sc2 fields change.

| Boundary | Ownership and checks |
| --- | --- |
| Linux-owned Node caller → `WslHostObservationProbe` | A genuine t3 `WslAdmissionVerifier` checks installer/observe authority, actual owner artifact verification and exact context before dispatch and again after the operation. The port receives only the fixed operation, frozen context and bounded budget; no caller executable or command. |
| Authenticated S1 host owner → PowerShell library | The owner authenticates the library before importing it, retains authenticated worker/probe assets, and independently verifies the fixed system WSL image and requested context. Default owner methods refuse. Concrete signed owner/packaging remains t9. |
| PowerShell library → Windows worker and selected WSL probe | One retained Windows worker and one explicit distribution/non-root-user WSL client per operation. Child environments are cleared, arguments are encoded individually, and warm/cold work plus Windows closure use the 15/120-second budget. Positive output follows process and asset cleanup. |
| Windows worker → current-user registration and backing | The worker owns opened registry, directory and backing-file handles across the Linux probe. It reopens/recompares identities and refuses deleted registrations, duplicate names, unknown layouts, reparse traversal and changed context. Registry identity is distinct from the documented configuration API's mode/UID/flags. |
| Host bundle → strict data decoder | Bounded UTF-8, canonical base64, closed shapes, duplicate/unsafe-number checks, fixed-length file identities and exact before/after continuity. The selected Linux user is not replaced with the distribution's default UID. Linux capability validation remains t5; observation data is not execution authority. |

Windows PowerShell 5.1 testing established two important implementation details:
the configuration API needs an isolated process with explicit COM security,
and .NET Framework redirected stdin can emit a UTF-8 BOM at writer creation.
The fixed launcher must configure BOM-free UTF-8 before reading a request. The
library refuses an unqualified encoding rather than changing a caller's console.
Safe fixed WSL option tokens remain bare; values are quoted when required.

The source build and all 29 focused cases passed with no skipped case and
confirmed coordinator cleanup. Native development fixtures additionally passed
14 exact `CommandLineToArgvW` round trips (including CJK and a supplementary
Unicode character), five registration-name cases, the default-owner refusal,
and suppression of positive output after an injected memory-stream cleanup
failure. The current helper and staging directories were removed after closure.
The native fixture used the user's approved process-only `RemoteSigned`
exception, with persistent policy scopes unchanged.

These are development and task validation inputs. The native fixture uses
synthetic owner ports and does not establish genuine signed host packaging,
private enrollment, the replacement/reparse/ACL fault matrix, or exact candidate
native/runtime qualification. Those remain t9 and t16/t17. Earlier failed
development-driver residue remains retained for deliberate reconciliation;
cleanup of the current fixture does not claim retirement of that history.

Evidence:

- `../evidence/s1-t4-self-check-2026-12-07.json`
- `../evidence/s1-t4-native-development-2026-12-07.json`
- `../evidence/s1-t4-windows-preflight-2026-12-07.json`

Cumulative Story BUILD approval remains deferred until the entire Story is built
and validated, as explicitly instructed by the user.
