# S1/t1 — critical author self-review

**Correction update:** both findings below are fixed in commit `9089d3f74`; registered t1 validation passed. See [correction closure](T1-REVIEW-FIXES.md). BUILD r1 remains pending human approval. The original findings and review-time evidence below are retained as history.

2026-12-06. Task `TASK-b96c401021db48d8-s1-t1`, approved PLAN r1 / LLD r2 / HLD r4. Source baseline `b255b46b3c18b8c091c609661a90114b84b10172` plus the nine uncommitted t1 implementation/test/asset files.

**Original review disposition: address two MED findings before validation/commit.** This was an author self-review, not independent signoff. Automated review endpoints were not invoked. The user explicitly excluded the already-logged broad-suite failures; they were not findings or blockers in this review. No implementation, approval, commit or push changed during that review; subsequent corrections are linked above.

## T1-CR-01 — MED: SID validation accepts impossible values and noncanonical forms

**Location:** `src/assets/wsl/wsl-v1.schema.json:38`, repeated in the binding definition. The regex limits decimal component digit counts, but not their actual ranges or canonical representation.

Direct probes of the compiled decoder, verified against the current source map and shipped schema, show:

| SID input | Actual codec result | Required result |
| --- | --- | --- |
| `S-1-5-4294967295` | accepted | Valid 32-bit subauthority boundary; shape acceptance is appropriate |
| `S-1-5-4294967296` | accepted | Refuse: subauthority exceeds unsigned 32-bit range |
| `S-1-281474976710656-1` | accepted | Refuse: authority exceeds 48-bit range; decimal form is also inappropriate |
| `S-1-0005-0001` | accepted | Refuse noncanonical decimal components with leading zeros |
| `S-1-0x000100000000-1` | refused | This is a valid SID-format hexadecimal authority; either support it or explicitly govern a narrower supported-owner SID policy |

The [Microsoft packet representation](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-dtyp/f992ad60-0fe4-4b87-9fed-beb478836861) specifies a six-byte authority and up to fifteen unsigned 32-bit subauthorities. The [SID string specification](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-dtyp/c92a27b1-c772-4fa7-a432-15df5f1b66a1) requires canonical decimal components without leading zeros and hexadecimal authority representation at or above 2^32.

**Impact:** t1's promise to reject malformed identifiers does not hold. A syntactically decoded `WslSelectionV1` may contain an impossible owner SID or reject a valid SID string. This is not a demonstrated ownership bypass: t1 data is unverified and later live SID/context verification is still required. It is nevertheless a concrete codec/conformance defect.

**Correction:** define one exact supported SID-string grammar with numeric bounds and canonical form, implement equivalent validation in the Node decoder and portable contract, and add valid boundary plus overflow/leading-zero/hex-authority fixtures. Do not normalize malformed identities silently or treat successful parsing as proof of the current user's identity.

## T1-CR-02 — MED: strict string boundaries diverge between schema consumers

**Locations:** `src/assets/wsl/wsl-v1.schema.json:31` and other `^…$` patterns; `src/assets/wsl/wsl-v1.vectors.json` negative corpus; consumer instructions in `src/assets/wsl/README.md`.

For a valid golden record with one field suffixed by an escaped newline, Node/Ajv rejects the field, but the installed independent Python draft-07 validator accepts the same schema reference and value:

| Field | Node decoder | Independent draft-07 validator |
| --- | --- | --- |
| `WslSelectionV1.profileId` | refused | accepted |
| `WslBindingV1.installationId` | refused | accepted |
| `WslReleaseIdentityV1.manifestDigest` | refused | accepted |
| `WslBindingV1.stateRoot` | refused | accepted |

The end-anchor semantics differ between the regex engines. These are otherwise valid, bounded UTF-8 JSON messages with scalar strings and no duplicate keys or unsafe numbers, so the documented raw lexical checks do not resolve the disagreement. This establishes an actual cross-engine divergence, **not** a claim that a JVM implementation has failed. Java is unavailable here, and no JVM conformance or native acceptance was tested. A consumer using fully compatible ECMAScript regex semantics should agree with Node; that requirement needs to be made explicit and proven rather than inferred from the label “draft-07”.

**Impact:** the published assets are intended as a shared Node/JVM/Shell contract, but different consumers can disagree about identity/digest/path validity. Current production code does not consume these new codecs, so no present cross-client exploit is claimed.

**Correction:** make whole-input and forbidden-character semantics unambiguous across the supported engines, and ship named schema/field negative vectors with explicit expected refusal for LF/CR/Unicode line terminator boundaries. Require each actual consumer to run those vectors using its chosen engine. Native/packaged JVM qualification still belongs to its later Story. Existing Node tests cover an internal newline (`bad\nvalue`), but the shared negative asset contains only lexical rejections and does not expose this schema-boundary mismatch.

## Checks that held

- All ten exported sc1/sc2 data declarations still match the approved HLD exactly. No function stub claims to implement enrollment; that belongs to t8.
- The compiled codec's source map and both copied runtime assets match the reviewed source bytes. The existing asset copier recursively ships the new asset directory.
- Only the new test imports the codec at runtime; existing production code has no new WSL consumer. Existing release trust code is unchanged.
- The prior focused run remains applicable by exact implementation hashes: six passing tests, no skips, and a clean TypeScript check. Those tests did not cover the findings above.
- An additional **2,510 numeric payload probes** were compared with an independent exact-rational Python oracle. No acceptance mismatch was found, including scientific notation, safe-integer boundaries, hidden fractional rounding and underflow. This sampling is not an exhaustive parser proof.
- Source inspection retained bounded byte/depth processing, decoded-key duplicate detection, fatal UTF-8 handling, surrogate rejection, closed union schemas, immutable results and preservation of `unavailable` / `actorsClosed:false`. None grants live context, signature or execution authority.

## Advice and limits

The root schema is a definitions catalog; validating the root alone accepts arbitrary JSON. The current Node decoder correctly selects a named `#/definitions/…` reference. Document this requirement for future consumers; it is advice, not a third defect in the current decoder.

The published type-name/ref binding and schema-boundary negative corpus should be made self-contained so future consumers do not need to reconstruct Node test code. The original S1 ER/sequence definitions remain applicable: this task implements data spelling and decoding, not new enrollment relationships or execution flows. No visual regeneration is required for this review.

Native Windows/WSL behavior, credentials, application execution and JVM conformance remain unverified. No actual admission, enrollment, production activation or destructive cleanup was exercised. Both findings are within the current t1 implementation scope and can be corrected there before its registered validation gate; no unrelated baseline fixes are requested.

Exact file hashes, probe inputs/results, independent validator version and limitations are in [self-review evidence](../evidence/s1-t1-critical-self-review-2026-12-06.json).
