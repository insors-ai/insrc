<!-- insrc:artifact TESTS-b96c401021db48d8-s1 -->

# Tests: b96c401021db48d8 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 183 pass, 0 fail, 0 skipped, 0 not found; 5 reported by the builder and not run by the gate.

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

Run at 2026-12-11T19:04:26.471Z on commit `f0de77892`. Tests check: **passed**. 77 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: integration: WSL guards preserve qualified Linux and macOS runtime selection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Native Linux and macOS direct CLI retain actual pipe TTY refusal without application imports | `scripts/__tests__/native-direct-entry.test.ts` |
| pass | Native Linux and macOS actual MCP retain SDK stdio with private HOME no daemon and no store imports | `scripts/__tests__/native-direct-entry.test.ts` |
| pass | Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | Recorded Windows bootstrap evidence matches the current signed subject and closed operations | `scripts/__tests__/wsl-bootstrap-packaging.test.ts` |
| pass | pins candidate Node distributions to the authenticated checksum inventory | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | rejects malformed version target URL digest layout and qualification policy | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | rejects unsupported and unqualified public targets without an environment bypass | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | keeps generated client assets signed release pins and native headers aligned | `scripts/__tests__/node-runtime-policy.test.ts` |
| pass | qualified IDE payload refuses development installers without release authority | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | packaged installer embeds exactly the canonical shared runtime assets and detects drift | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | standalone packaged installer enforces public target policy without global Node or adjacent files | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | IDE-composed MCP registration executes the official owned runtime wrapper and preserves caller cwd | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | private candidate packaged installer uses the exact official archive independently of public target enablement | `scripts/__tests__/node-runtime-packaging.test.ts` |
| pass | actual owned source staging retains legacy selection on native failure and binds only the ready candidate | `scripts/__tests__/node-runtime-migration-native.test.ts` |
| pass | selected source shell and TUI updates refuse in-place mutation and retain the ready binding | `scripts/__tests__/node-runtime-migration-native.test.ts` |
| pass | installer refuses an existing non-Darwin source tree before lockfile dependencies or database bytes can change | `scripts/__tests__/node-runtime-migration-native.test.ts` |
| pass | shell fresh install and restart preflight retain official Node while unauthenticated updates preserve installed bytes | `scripts/__tests__/node-runtime-shell-native.test.ts` |
| pass | fresh installer uses official Node with absent Node and ambient Node20 or Node26 | `scripts/__tests__/node-runtime-shell-native.test.ts` |
| pass | successful restart retains actual official helper and daemon child identity across the runtime matrix | `scripts/__tests__/node-runtime-shell-native.test.ts` |
| pass | Native Linux TUI and detached daemon source updates retain handoff outcomes and owned cleanup | `scripts/__tests__/source-consumers-native.test.ts` |
| pass | Native Linux MCP and daemon start resolve signed source selection and refuse malformed state | `scripts/__tests__/source-consumers-native.test.ts` |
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
| `scripts/__tests__/node-runtime-migration-native.test.ts` | 0 | 3 | 22 s |  |
| `scripts/__tests__/node-runtime-packaging.test.ts` | 0 | 5 | 13.3 s |  |
| `scripts/__tests__/node-runtime-policy.test.ts` | 0 | 4 | 0.5 s |  |
| `scripts/__tests__/node-runtime-shell-native.test.ts` | 0 | 4 | 51.1 s |  |
| `scripts/__tests__/source-consumers-native.test.ts` | 0 | 4 | 354.3 s |  |
| `scripts/__tests__/wsl-bootstrap-packaging.test.ts` | 0 | 2 | 11 s |  |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 8 | 1 s |  |
| `scripts/__tests__/wsl-native-inventory.test.ts` | 0 | 11 | 6.2 s |  |
| `src/shared/__tests__/source-installation.test.ts` | 0 | 3 | 0.8 s |  |
| `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` | 0 | 14 | 45 s |  |
| `src/shared/__tests__/wsl-environment.test.ts` | 0 | 3 | 0.6 s |  |
| `src/shared/__tests__/wsl-evidence.test.ts` | 0 | 5 | 0.6 s |  |
| `src/shared/__tests__/wsl-runtime-admission.test.ts` | 0 | 12 | 0.9 s |  |

## t16

Run at 2026-12-12T06:42:41.092Z on commit `f3415509c`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: live: Windows WSL preflight records the exact supported Linux environment**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t16-resumed-2026-12-12/summary.json and 001-negatives-55ff57df-76f7-486d-af8c-179cbbdb9042.json: actual Windows26300.9974/WSL3.0.5.0/Ubuntu24.04.5/glibc2.39/kernel6.18.58.1, explicit SID/distro registration/backing/ext4 UID context, host-Linux-host bounce and eleven capabilities; owned runtime inventory405b291f15aeb0ed69a81bc8dda5c69e48e1cf53ec0dd58e00f29d435f2621a5.

**live: live: Windows WSL selection rejects wrong context and unavailable capabilities**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t16-resumed-2026-12-12/001-negatives-55ff57df-76f7-486d-af8c-179cbbdb9042.json:13 native preflight cases, wrong distro/user, registration/SID substitution, absent interop, actual child-only pidfd_open denial with filter marker and source-actor refusal3 (not setup125), actual fixture deletion and kernel child closure. Native timeout proof: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t16-native-2026-12-12/host-result.json.

**live: Native Windows ACL/reparse/argv and host-Linux enrollment fault matrix retains exact closure**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T16-IMPLEMENTATION.md and evidence/s1-t16-resumed-2026-12-12/summary.json/retention.json:101/101 main and9/9 supplemental enrollment steps, actual native Windows profile217 + shell32argv20, genuine installer admission and exact measured Node/harness/native images, independent profile generations/shared installation, concurrency, lost acknowledgments, before/after publication and physical filesystem/native persistence faults, cancellation, legacy/partial/denied/missing metadata. All7067 native calls closed;110 Linux scopes confirmed closed;109 queued jobs stopped in worker-closed.json. No missing/fail/skip. No S8 receipt/production activation.

## t17

Run at 2026-12-12T10:17:29.189Z on commit `99afc0f15`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: live: WSL owned runtime builds and exercises all required native components**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T17-IMPLEMENTATION.md and evidence/s1-t17-native-2026-12-12/{summary.json,candidate-inventory.json,build-result.json,build-logs/retention.json,native-result.json,fixture-disposal.json,worker-closed.json,retention.json}. Fresh exact a2ffa94b9 ext4 source with authenticated owned Node22.22.1/npm/pinned headers: npm ci/full build exit0,682 packages/185 native artifacts, no unavailable entries. Complete70/70 actual native cases, no failures/skips; every case ID matches plan/result/kernel closure. Synthetic Secret Service CRUD/deletion passed; full receipt exported by SHA before fd-relative deletion of only closed per-run synthetic fixtures, confirmed absent/handles closed. Source/runtime/enrollment and failed evidence retained. Seven Windows queue jobs/worker closed. Stable T16 profile matches. Actual Linux/Mac compatibility evidence retained; no S8/production activation.

**live: Changed candidate native bytes or missing required case cannot reuse prior S1 qualification**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-native-2026-12-12/{changed-native-result.json,missing-required-result.json,queue-results/003-changed-native-744146f7-2d39-4898-8711-61de52d34afa.json,queue-results/004-missing-required-7498984e-6d4e-4e7f-9b61-d87f8b770ecb.json,controller-source/prepare-queue.py,source-archive-set.json,native-result.json}. Genuine qualification grants exercised actual altered fs-ext bytes and physically missing required keytar binding against exact frozen candidate subject. Both produced inventory-drift diagnostics and real artifact refusal before any native fixture appeared, restored candidate SHA/path and confirmed kernel child closure. The complete positive70-case suite subsequently reverified original inventory before/after. Prior floor refusal and incorrect-wrapper attempt retained separately as failed, never relabeled pass.
