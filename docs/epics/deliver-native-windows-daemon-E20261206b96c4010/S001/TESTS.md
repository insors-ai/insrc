<!-- insrc:artifact TESTS-b96c401021db48d8-s1 -->

# Tests: b96c401021db48d8 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 215 pass, 0 fail, 0 skipped, 2 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-06T15:40:30.407Z on commit `9089d3f74`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL V1 shared schema corpus agrees with the decoder for SID and string boundaries | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 SID decimal range alternatives cover every boundary without normalization | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 golden contracts preserve exact fields, role branches and unavailable observations | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 rejects missing, unknown, nested and cross-role authority fields | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 refuses duplicate keys, invalid scalars and unsafe lexical numbers before rounding | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 validates identifier, path, version, number and primitive boundaries without coercion | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 enforces fatal UTF-8, Unicode scalars, byte-size and nesting limits | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 decoded values and schema are immutable data with bounded local failures | `src/shared/__tests__/wsl-codec.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-codec.test.ts` | 0 | 8 | 0.6 s |  |

## t2

Run at 2026-12-06T17:04:57.110Z on commit `142b25aa2`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: contract: WSL fingerprints distinguish stable context and exact artifact inputs**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL fingerprint canonical UTF-8 and domain separation match independent Python golden hashes | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL execution subject binds every measured artifact and refuses external authorization fields | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL environment binds stable identity and topology while boot and live fixture observations stay separate | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL measured trees bind exact bytes, root permissions and file symlink hardlink topology | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL fingerprint inputs reject ambiguous raw JSON and unsafe object values without invoking code | `src/shared/__tests__/wsl-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-evidence.test.ts` | 0 | 5 | 0.5 s |  |

## t3

Run at 2026-12-06T19:12:35.893Z on commit `b95d9bd09`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: unit: WSL admission rejects mismatched registration user runtime and qualification**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL admission refuses changed registration UID home generation boot mount runtime and fixture identity | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floors durably retain minimum sequences and revocations even when requests fail | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL role high-water marks allow exact retry but reject rollback and same-sequence equivocation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL authority refuses stale unavailable malformed or equivocal signed metadata without fallback | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floor publication interrupts fence subsequent admission instead of guessing a committed outcome | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floor ownership refuses missing unsafe or redirected state and serializes concurrent admissions | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL rechecks current authority before committing a grant and retains a newly observed revocation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL pins dependency ports and the authorized operation before any awaited observation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |

**unit: contract: WSL grants admit full isolated paths without measured policy edits**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL independent OpenSSL fixtures verify exact signing domains and frozen subjects | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL installer requires no daemon or selected payload and admits fixed controls only | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL qualification and production admit full isolated or production entry families with unchanged measured policy | `src/shared/__tests__/wsl-runtime-admission.test.ts` |

**integration: integration: WSL qualification evidence cannot promote production support**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL qualification signatures and evidence never promote production or cross authority lanes | `src/shared/__tests__/wsl-runtime-admission.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-runtime-admission.test.ts` | 0 | 12 | 0.6 s |  |

## t4

Run at 2026-12-07T06:03:21.310Z on commit `4c1f22b9a`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Fixed Windows probe rejects argv injection, localized identity, substituted registration and unauthenticated bootstrap**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Fixed Windows probe rejects argv injection, localized identity, substituted registration and unauthenticated bootstrap | `src/shared/__tests__/wsl-host-observation.test.ts` |
| pass | WSL host data requires fresh genuine installer authority around the exact fixed operation | `src/shared/__tests__/wsl-host-observation.test.ts` |
| pass | WSL Windows frames reject malformed identity encoding unknown authority and partial native results | `src/shared/__tests__/wsl-host-observation.test.ts` |
| pass | WSL host opaque Linux frames and bounded transport never turn missing data into capability evidence | `src/shared/__tests__/wsl-host-observation.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-host-observation.test.ts` | 0 | 4 | 0.5 s |  |

## t5

Run at 2026-12-07T12:07:30.512Z on commit `5e9d60982`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: unit: WSL detection cannot be bypassed by removing or forging environment hints**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL detection cannot be bypassed by removing or forging environment hints | `src/shared/__tests__/wsl-environment.test.ts` |
| pass | Linux observation requires exact selected context admitted profile closed capabilities and ext4 roots | `src/shared/__tests__/wsl-environment.test.ts` |

**integration: Linux preflight rejects foreign nested mounts, missing interop and unsafe user context before effects**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Linux preflight rejects foreign nested mounts missing interop and unsafe user context before effects | `src/shared/__tests__/wsl-environment.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-environment.test.ts` | 0 | 3 | 0.5 s |  |

## t6

Run at 2026-12-07T13:05:43.070Z on commit `1664ec484`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Private host profiles refuse broad ACL/reparse substitution and uncertain generation publication**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Fixed host profile boundary rejects alternate roots commands and mismatched pending context before dispatch | `src/shared/__tests__/wsl-host-profiles.test.ts` |
| pass | Host profile metadata preserves pending state and refuses uncertain or forged active publication | `src/shared/__tests__/wsl-host-profiles.test.ts` |
| pass | Commit replies bind the exact enrollment digest and independently fenced profile generation | `src/shared/__tests__/wsl-host-profiles.test.ts` |
| pass | Fixed profile owner receives an immutable bounded snapshot and cannot return generic unavailable as success | `src/shared/__tests__/wsl-host-profiles.test.ts` |
| pass | Recorded native NTFS profile evidence matches source and strict host codecs | `src/shared/__tests__/wsl-host-profiles.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-host-profiles.test.ts` | 0 | 5 | 0.4 s |  |

## t7

Run at 2026-12-07T13:34:12.007Z on commit `11468fcc1`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Empty Linux anchor reservation never adopts legacy content or opens product stores**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Empty Linux anchor reservation never adopts legacy content or opens product stores | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment rejects legacy empty partial symlink and foreign-mount namespaces without adoption | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux intent retries bind bootstrap context generation purpose and explicit installation target | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux reservation preserves exact pending UUID across every persistence interruption | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux namespace initialization uncertainty and anchor substitution retain recovery evidence | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux kernel exclusion refuses a competing enrollment and releases only the retained descriptor | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux partial journals and foreign staged records fence new effects instead of replay or overwrite | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment capacity is checked before adding an intent or an anchor | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment refuses stale live context before creation and never turns denied metadata into absence | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux inspection retains its original intent when caller objects change across authorization | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Known reserved anchors remain metadata references after an application owner populates them | `src/shared/__tests__/wsl-enrollment.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-enrollment.test.ts` | 0 | 11 | 2 s |  |

## t8

Run at 2026-12-07T15:27:22.837Z on commit `d61acd24a`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: integration: WSL enrollment fences concurrent and interrupted generations**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL enrollment fences concurrent and interrupted generations | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Cancellation after every enrollment boundary withholds a binding and joins only the same intent | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Lost native-host acknowledgements cannot publish or reallocate from one-sided progress | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Concurrent enrollment IDs are fenced before a second installation or generation commit | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Host intent fencing refuses competing Linux namespaces before allocating either replacement anchor | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Independent profile histories may share an installation and stale committed generations cannot rebind | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Linux profile generations are scoped by Windows owner SID as well as profile ID | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |

**integration: integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL preinstall enrollment needs no daemon and retains uncertain anchors | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Linux profile commit stages are retained and reconciled without advancing the host early | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Enrollment refuses legacy denied partial or missing recorded Linux state instead of guessing absence | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Filesystem write flush rename and read-back faults or cancellation preserve evidence before host activation | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Fresh enrollment owners reobserve context without changing committed generation or retaining descriptors | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Prepared Linux intent binds the exact future host pending digest before anchor creation | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | A known full host pending record joins the intent fence and cancellation leaves it inspectable | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Recorded native NTFS profile evidence matches source and strict host codecs | `src/shared/__tests__/wsl-host-profiles.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` | 0 | 14 | 45.4 s |  |
| `src/shared/__tests__/wsl-host-profiles.test.ts` | 0 | 6 | 0.5 s |  |

## t9

Run at 2026-12-08T10:14:07.150Z on commit `b30e542d4`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | Recorded Windows bootstrap evidence matches the current signed subject and closed operations | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | Fixed bootstrap requests reject caller code roots keys roles and application operations | `src/shared/__tests__/wsl-bootstrap.test.ts` |
| pass | Bootstrap floor registration survives loss or interruption without resetting authority replay state | `src/shared/__tests__/wsl-bootstrap.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-bootstrap-packaging.test.ts` | 0 | 2 | 10.9 s |  |
| `src/shared/__tests__/wsl-bootstrap.test.ts` | 0 | 8 | 0.6 s |  |

## t10

Run at 2026-12-08T12:39:13.057Z on commit `def8b964a`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Native inventory follows candidate lock/resolver closure and detects an omitted native binary**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Native inventory follows candidate lock/resolver closure and detects an omitted native binary | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Candidate inventory refuses missing required packages unlocked resolution and escaping links | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Lock packages whose names match Node built-ins retain their package dependency edges | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Candidate hardlinks retain exact internal topology and reject external or omitted links | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | CLI and Ollama inventory measures presence without invoking tools or reading credentials | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Fresh candidate preparation refuses invalid context before checkout package hooks or build effects | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Owned npm accepts distinct private empty user and global configs without inherited settings | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Native ELF inventory records actual architecture and linked library bytes without executing the candidate | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Relocatable compiler output is retained as build input rather than a runtime load target | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Build owner records naturally exited adopted helpers and refuses failed or surviving descendants | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Recorded WSL candidate preparation matches pinned source runtime inventory and actual closure | `scripts/__tests__/wsl-native-inventory.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-native-inventory.test.ts` | 0 | 11 | 6 s |  |

## t11

Run at 2026-12-08T14:31:20.668Z on commit `d7a6b4ec6`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**smoke: Disposable native fixtures prove parser/storage/flock/credential operations and exact owned closure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Native case policy accounts for every measured runtime artifact and all shipped grammar versions | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Unknown added native components unsupported bytes and missing required packages cannot inherit a pass | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Native execution subject excludes case identities but binds code runtime compiler and policy bytes | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Genuine qualification signature and candidate subject precede fixture creation and native calls | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Suite accounting refuses missing failed or unclosed cases without relabeling them as qualification | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Private native owner performs real parser and flock operations and proves exact child closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Changed native bytes are refused before dlopen and the private owner still proves closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Recorded WSL native suite binds genuine isolated authority every required case and exact owned closure | `scripts/__tests__/wsl-native-cases.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 8 | 0.9 s |  |

## t12

Run at 2026-12-08T15:53:42.089Z on commit `baecc44b7`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: integration: installed WSL entries refuse before fallback or startup effects**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Unprepared installed WSL entries refuse before bootstrap fallback managed runtime or log effects | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Prepared source and bundle entries require genuine qualification and use only its bound toolchain | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Changed owner runtime trust or live context cannot reach installed application fallback | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Installed application entry needs a distinct production grant and rejects altered bootstrap runtime | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Typed WSL entry scope gates toolchain and source absence before fallback and binds private paths | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Qualified status dispatch uses its enrolled socket and owner closure failure is terminal | `scripts/__tests__/wsl-installed-entry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-installed-entry.test.ts` | 0 | 6 | 42.9 s |  |

## t13

Run at 2026-12-11T15:20:59.255Z on commit `f96dce196`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Direct daemon refusal precedes actual effectful/native import and first store-open sentinel**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Direct unprepared daemon refuses before the actual production body module is loaded | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Unsupported native backend platform is refused before actual daemon body imports | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Direct signed daemon loads real native and store sentinels only after admission and retains pre-existing port paths | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Qualified direct entry reaches the actual production dependency graph while invalid grants cannot | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | WSL daemon workers admit before native bodies serialize starts and fence queued shutdown work | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Direct daemon rejects a genuine owner returned for a different application operation | `scripts/__tests__/wsl-daemon-entry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-daemon-entry.test.ts` | 0 | 6 | 29.9 s |  |

## t14

Run at 2026-12-11T16:14:48.348Z on commit `252ddad23`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Direct CLI/MCP/recovery entry admission preserves TTY, stdio and no-daemon bootstrap**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Unprepared direct CLI MCP recovery and native probes refuse before actual effectful imports | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Signed CLI keeps real pipe refusal and real PTY admission before lazy UI imports | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Signed MCP runs the real logger session and SDK server with clean stdio and no daemon | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Independent signed recovery works with an empty anchor no selected payload and no socket | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Recovery code tampering and wrong role fail before body imports and installer cannot route applications | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Qualification grant cannot replace independent installer recovery authority | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Actual native smoke entry requires application authority for the exact candidate before loading modules | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Installer recovery cannot run the actual native smoke entry | `scripts/__tests__/wsl-direct-entry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-direct-entry.test.ts` | 0 | 8 | 49.5 s |  |

## t15

Run at 2026-12-11T18:01:09.292Z on commit `c00b1c214`. Tests check: **failed**. 109 pass, 0 fail, 0 skipped, 2 not found; 0 reported by the builder and not run by the gate.

named test cases that did not pass: not found: 'standalone packaged installer bootstraps official Node without global Node or adjacent files' in scripts/__tests__/node-runtime-packaging.test.ts; not found: 'IDE-composed MCP registration executes the official owned runtime wrapper and preserves caller cwd' in scripts/__tests__/node-runtime-packaging.test.ts

**integration: integration: WSL guards preserve qualified Linux and macOS runtime selection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Native Linux and macOS direct CLI retain actual pipe TTY refusal without application imports | `scripts/__tests__/native-direct-entry.test.ts` |
| pass | Native Linux and macOS actual MCP retain SDK stdio with private HOME no daemon and no store imports | `scripts/__tests__/native-direct-entry.test.ts` |
| pass | Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | Recorded Windows bootstrap evidence matches the current signed subject and closed operations | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | Unprepared direct CLI MCP recovery and native probes refuse before actual effectful imports | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Signed CLI keeps real pipe refusal and real PTY admission before lazy UI imports | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Signed MCP runs the real logger session and SDK server with clean stdio and no daemon | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Independent signed recovery works with an empty anchor no selected payload and no socket | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Recovery code tampering and wrong role fail before body imports and installer cannot route applications | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Qualification grant cannot replace independent installer recovery authority | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Actual native smoke entry requires application authority for the exact candidate before loading modules | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Installer recovery cannot run the actual native smoke entry | `scripts/__tests__/wsl-direct-entry.test.ts` |
| pass | Unprepared installed WSL entries refuse before bootstrap fallback managed runtime or log effects | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Prepared source and bundle entries require genuine qualification and use only its bound toolchain | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Changed owner runtime trust or live context cannot reach installed application fallback | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Installed application entry needs a distinct production grant and rejects altered bootstrap runtime | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Typed WSL entry scope gates toolchain and source absence before fallback and binds private paths | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Qualified status dispatch uses its enrolled socket and owner closure failure is terminal | `scripts/__tests__/wsl-installed-entry.test.ts` |
| pass | Direct unprepared daemon refuses before the actual production body module is loaded | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Unsupported native backend platform is refused before actual daemon body imports | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Direct signed daemon loads real native and store sentinels only after admission and retains pre-existing port paths | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Qualified direct entry reaches the actual production dependency graph while invalid grants cannot | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | WSL daemon workers admit before native bodies serialize starts and fence queued shutdown work | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | Direct daemon rejects a genuine owner returned for a different application operation | `scripts/__tests__/wsl-daemon-entry.test.ts` |
| pass | pins candidate Node distributions to the authenticated checksum inventory | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | rejects malformed version target URL digest layout and qualification policy | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | rejects unsupported and unqualified public targets without an environment bypass | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | keeps generated client assets signed release pins and native headers aligned | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | bootstraps without PATH Node and reuses a verified cache offline | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | rejects digest traversal links devices and runtime identity before publication | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | rejects cache corruption even when its cached inventory is rewritten | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | serializes concurrent publication and removes only owned failed stages | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | publishes one canonical binding and refuses escaping or unqualified roots | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | cleans an actually interrupted bootstrap and retries without publishing partial state | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | retries incomplete provisioning without selecting or deleting an unrelated stage | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | binding interruption preserves the old record and selected runtime without deleting referenced objects | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | source binding consumption rejects changed metadata and escaping directories | `scripts/__tests__/node-runtime-store.test.ts` |
| pass | qualified IDE payload refuses development installers without release authority | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | packaged installer embeds exactly the canonical shared runtime assets and detects drift | `scripts/__tests__/node-runtime-packaging.test.ts` |
| not found | standalone packaged installer bootstraps official Node without global Node or adjacent files | `scripts/__tests__/node-runtime-packaging.test.ts` |
| not found | IDE-composed MCP registration executes the official owned runtime wrapper and preserves caller cwd | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | bootstraps the official archive in an empty HOME without PATH Node or npm | `scripts/__tests__/node-runtime-bootstrap-native.test.ts` |
| pass | native Python imports leave the owned npm distribution byte-for-byte reusable through shell and TUI environments | `scripts/__tests__/node-runtime-python-native.test.ts` |
| pass | shell and TUI npm lifecycle children default ONNX CUDA to skip while retaining explicit environment values | `scripts/__tests__/node-runtime-python-native.test.ts` |
| pass | Linux selector/journal reject malformed, linked and nonprivate files | `src/shared/__tests__/source-installation.test.ts` |
| pass | Atomic publication with unknown fsync/rename outcome reconciles safely | `src/shared/__tests__/source-installation.test.ts` |
| pass | Linux source journal serializes competing writers | `src/shared/__tests__/source-installation.test.ts` |

**integration: integration: WSL qualification evidence cannot promote production support**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL independent OpenSSL fixtures verify exact signing domains and frozen subjects | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL installer requires no daemon or selected payload and admits fixed controls only | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL qualification and production admit full isolated or production entry families with unchanged measured policy | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL qualification signatures and evidence never promote production or cross authority lanes | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL admission refuses changed registration UID home generation boot mount runtime and fixture identity | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floors durably retain minimum sequences and revocations even when requests fail | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL role high-water marks allow exact retry but reject rollback and same-sequence equivocation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL authority refuses stale unavailable malformed or equivocal signed metadata without fallback | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floor publication interrupts fence subsequent admission instead of guessing a committed outcome | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL floor ownership refuses missing unsafe or redirected state and serializes concurrent admissions | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL rechecks current authority before committing a grant and retains a newly observed revocation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL pins dependency ports and the authorized operation before any awaited observation | `src/shared/__tests__/wsl-runtime-admission.test.ts` |
| pass | WSL detection cannot be bypassed by removing or forging environment hints | `src/shared/__tests__/wsl-environment.test.ts` |
| pass | Linux observation requires exact selected context admitted profile closed capabilities and ext4 roots | `src/shared/__tests__/wsl-environment.test.ts` |
| pass | Linux preflight rejects foreign nested mounts missing interop and unsafe user context before effects | `src/shared/__tests__/wsl-environment.test.ts` |
| pass | WSL fingerprint canonical UTF-8 and domain separation match independent Python golden hashes | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL execution subject binds every measured artifact and refuses external authorization fields | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL environment binds stable identity and topology while boot and live fixture observations stay separate | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL measured trees bind exact bytes, root permissions and file symlink hardlink topology | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL fingerprint inputs reject ambiguous raw JSON and unsafe object values without invoking code | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | Empty Linux anchor reservation never adopts legacy content or opens product stores | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment rejects legacy empty partial symlink and foreign-mount namespaces without adoption | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux intent retries bind bootstrap context generation purpose and explicit installation target | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux reservation preserves exact pending UUID across every persistence interruption | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux namespace initialization uncertainty and anchor substitution retain recovery evidence | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux kernel exclusion refuses a competing enrollment and releases only the retained descriptor | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux partial journals and foreign staged records fence new effects instead of replay or overwrite | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment capacity is checked before adding an intent or an anchor | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux enrollment refuses stale live context before creation and never turns denied metadata into absence | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Linux inspection retains its original intent when caller objects change across authorization | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | Known reserved anchors remain metadata references after an application owner populates them | `src/shared/__tests__/wsl-enrollment.test.ts` |
| pass | WSL enrollment fences concurrent and interrupted generations | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | WSL preinstall enrollment needs no daemon and retains uncertain anchors | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Cancellation after every enrollment boundary withholds a binding and joins only the same intent | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Lost native-host acknowledgements cannot publish or reallocate from one-sided progress | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Concurrent enrollment IDs are fenced before a second installation or generation commit | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Host intent fencing refuses competing Linux namespaces before allocating either replacement anchor | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Linux profile commit stages are retained and reconciled without advancing the host early | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Enrollment refuses legacy denied partial or missing recorded Linux state instead of guessing absence | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Filesystem write flush rename and read-back faults or cancellation preserve evidence before host activation | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Independent profile histories may share an installation and stale committed generations cannot rebind | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Fresh enrollment owners reobserve context without changing committed generation or retaining descriptors | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Prepared Linux intent binds the exact future host pending digest before anchor creation | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Linux profile generations are scoped by Windows owner SID as well as profile ID | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | A known full host pending record joins the intent fence and cancellation leaves it inspectable | `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` |
| pass | Native inventory follows candidate lock/resolver closure and detects an omitted native binary | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Candidate inventory refuses missing required packages unlocked resolution and escaping links | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Lock packages whose names match Node built-ins retain their package dependency edges | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Candidate hardlinks retain exact internal topology and reject external or omitted links | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | CLI and Ollama inventory measures presence without invoking tools or reading credentials | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Fresh candidate preparation refuses invalid context before checkout package hooks or build effects | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Owned npm accepts distinct private empty user and global configs without inherited settings | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Native ELF inventory records actual architecture and linked library bytes without executing the candidate | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Relocatable compiler output is retained as build input rather than a runtime load target | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Build owner records naturally exited adopted helpers and refuses failed or surviving descendants | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Recorded WSL candidate preparation matches pinned source runtime inventory and actual closure | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Native case policy accounts for every measured runtime artifact and all shipped grammar versions | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Unknown added native components unsupported bytes and missing required packages cannot inherit a pass | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Native execution subject excludes case identities but binds code runtime compiler and policy bytes | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Genuine qualification signature and candidate subject precede fixture creation and native calls | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Suite accounting refuses missing failed or unclosed cases without relabeling them as qualification | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Private native owner performs real parser and flock operations and proves exact child closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Changed native bytes are refused before dlopen and the private owner still proves closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Recorded WSL native suite binds genuine isolated authority every required case and exact owned closure | `scripts/__tests__/wsl-native-cases.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/native-direct-entry.test.ts` | 0 | 2 | 5.4 s |  |
| `scripts/__tests__/node-runtime-bootstrap-native.test.ts` | 0 | 1 | 4.6 s |  |
| `scripts/__tests__/node-runtime-packaging.test.ts` | 0 | 2 | 9.2 s |  |
| `scripts/__tests__/node-runtime-policy.test.ts` | 0 | 4 | 0.5 s |  |
| `scripts/__tests__/node-runtime-python-native.test.ts` | 0 | 2 | 20.8 s |  |
| `scripts/__tests__/node-runtime-store.test.ts` | 0 | 9 | 5 s |  |
| `scripts/__tests__/wsl-bootstrap-packaging.test.ts` | 0 | 2 | 11.2 s |  |
| `scripts/__tests__/wsl-daemon-entry.test.ts` | 0 | 6 | 32.1 s |  |
| `scripts/__tests__/wsl-direct-entry.test.ts` | 0 | 8 | 46.9 s |  |
| `scripts/__tests__/wsl-installed-entry.test.ts` | 0 | 6 | 47.3 s |  |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 8 | 1.1 s |  |
| `scripts/__tests__/wsl-native-inventory.test.ts` | 0 | 11 | 6.6 s |  |
| `src/shared/__tests__/source-installation.test.ts` | 0 | 3 | 0.8 s |  |
| `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` | 0 | 14 | 45.6 s |  |
| `src/shared/__tests__/wsl-enrollment.test.ts` | 0 | 11 | 2.2 s |  |
| `src/shared/__tests__/wsl-environment.test.ts` | 0 | 3 | 0.6 s |  |
| `src/shared/__tests__/wsl-evidence.test.ts` | 0 | 5 | 0.6 s |  |
| `src/shared/__tests__/wsl-runtime-admission.test.ts` | 0 | 12 | 0.8 s |  |
