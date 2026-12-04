<!-- insrc:artifact BUILD-82635921969fa5c7-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-04T17:55:52.128Z  ·  **Updated:** 2026-12-04T18:00:56.496Z

**Commit:** eea3cf47b

## Scope

Language registration loses errors and values, accepts impossible names, and calls different versions equal

All five were reproduced with the module's own functions on Node 22.22.1.

1. Version order. With either the semver or the Go module scheme, compare 1.2.3-9007199254740992 with 1.2.3-9007199254740993 (a leading v for Go). The answer is 'equal' in both directions; the first should be 'less'. The same happens for 1.2.3-a.100000000000000000001 and 1.2.3-a.100000000000000000002.

2. Lost errors. Register a unit whose claim rule has the file name 1n (a bigint) and whose source suffix list is empty. Observed: nothing is listed as missing and the only problem is that the unit could not be read. Expected: the bad claim name and the missing suffix list are both named.

3. Lost values. Give a descriptor its languageId through a class getter and keep the other fields as ordinary properties. The descriptor check accepts it; registration refuses it as having no languageId. A claim rule whose fileName is a getter is likewise refused with the name shown as undefined.

4. Impossible names. Register a unit with a claim file name, a source suffix and a skipped folder name that each contain a NUL character. It is accepted, although no file or folder can have such a name, so the rules can never take effect.

5. Overstated guarantee. Register a unit whose version comparison hook returns a field of its own object, then change that field. The registered unit's answer changes, although the design says a later change to the caller's object changes nothing.

Root cause

1. The comparer passes both versions to the semver library once each is judged valid. The library turns two all-digit pre-release identifiers into JavaScript numbers before comparing them, so values beyond 2 to the 53rd round to the same number.

2. After reporting a claim rule's bad file name, the descriptor check still builds a key for repeated rules by serialising the raw values. Serialising a bigint throws, and the registry's guard around the whole examination then replaces every finding with one general message.

3. The registry copies the descriptor and everything nested in it by listing each object's own enumerable properties. A value supplied by a getter on a class is not among them, so the copy the check sees differs from what the caller's object answers.

4. The three name rules refuse path separators and, where relevant, dot names and stars, but say nothing about the NUL character.

5. The registry copies the descriptor, but binds each hook to the caller's original object so that a class-written language can use its own data. What a hook reads through that object is therefore live. The design's wording promised more than that.

Fix intent

1. Versions of the semver and Go module schemes are ordered exactly whatever the length of their numeric pre-release identifiers; two different versions are never reported equal because of rounding.

2. A value of the wrong type is reported as its own problem and the rest of the check carries on, so one refusal still names every missing and inconsistent part.

3. Registration keeps every declared descriptor value that the caller's object answers, at every level, whether it is an ordinary property or a getter, and what is checked is what is stored.

4. A claim file name, source suffix or skipped folder name containing a NUL character is refused.

5. The guarantee is stated as it is, with no change of behaviour (decided by the user): registration fixes the description and which methods are the hooks; a hook's answer depends only on what it is given, and anything it remembers between calls must not change that answer. The unit contract's comments say so and a test shows the limit. The approved design of the earlier Story is not rewritten; this record corrects its sentence.

Each correction comes with a test that fails before it. Not part of this defect: a very large time limit, which belongs with the code that runs hooks in the next Story; the data model diagram generator; and how language descriptions keep up with new versions of languages and their tools.

## Summary

Fixed the five defects in the language-coverage module (commits a65e85be2 and eea3cf47b). 1. The semver and go-module comparer orders pre-release identifiers itself, numbers by length then text. The library judges and orders only the release part; the rest of the version is read here, so a version longer than the library's 256-character limit is ordered too (the second commit, after the first validation found that limit). Tests check that ordinary versions order as the library orders them and that a list of odd strings is accepted exactly when the library accepts it. Core numbers beyond the library's bound stay uncomparable, as before. 2. Printing a wrong value never throws, and the repeated-claim check runs only when both its fields are text. 3. The registry copies each declared descriptor field the caller's object answers, including class getters and inherited values. 4. NUL is refused in claim names, source suffixes and skipped folder names. 5. The limit of what registration fixes about hooks is stated in the unit contract and shown by a test, with no behaviour change. Self-check: module tests 43 of 43 pass and the project typecheck is clean; the tests for faults 1 to 4 failed before their fixes; the test for point 5 passes before and after by design. Not done or not checked: the full test sweep was not run (nothing outside the module imports it); very large time limits are left to the Story that runs hooks.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/__tests__/registry.test.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/__tests__/version-comparers.test.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/descriptor-check.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/registry.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/unit.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
- `src/workflow/language-coverage/version-comparers.ts` — **insrc-build** (2026-12-04T18:00:56.496Z)
