<!-- insrc:artifact ISSUE-82635921969fa5c7 -->

# Language registration loses errors and values, accepts impossible names, and calls different versions equal

## Reproduction

All five were reproduced with the module's own functions on Node 22.22.1.

1. Version order. With either the semver or the Go module scheme, compare 1.2.3-9007199254740992 with 1.2.3-9007199254740993 (a leading v for Go). The answer is 'equal' in both directions; the first should be 'less'. The same happens for 1.2.3-a.100000000000000000001 and 1.2.3-a.100000000000000000002.

2. Lost errors. Register a unit whose claim rule has the file name 1n (a bigint) and whose source suffix list is empty. Observed: nothing is listed as missing and the only problem is that the unit could not be read. Expected: the bad claim name and the missing suffix list are both named.

3. Lost values. Give a descriptor its languageId through a class getter and keep the other fields as ordinary properties. The descriptor check accepts it; registration refuses it as having no languageId. A claim rule whose fileName is a getter is likewise refused with the name shown as undefined.

4. Impossible names. Register a unit with a claim file name, a source suffix and a skipped folder name that each contain a NUL character. It is accepted, although no file or folder can have such a name, so the rules can never take effect.

5. Overstated guarantee. Register a unit whose version comparison hook returns a field of its own object, then change that field. The registered unit's answer changes, although the design says a later change to the caller's object changes nothing.

## Root cause

1. The comparer passes both versions to the semver library once each is judged valid. The library turns two all-digit pre-release identifiers into JavaScript numbers before comparing them, so values beyond 2 to the 53rd round to the same number.

2. After reporting a claim rule's bad file name, the descriptor check still builds a key for repeated rules by serialising the raw values. Serialising a bigint throws, and the registry's guard around the whole examination then replaces every finding with one general message.

3. The registry copies the descriptor and everything nested in it by listing each object's own enumerable properties. A value supplied by a getter on a class is not among them, so the copy the check sees differs from what the caller's object answers.

4. The three name rules refuse path separators and, where relevant, dot names and stars, but say nothing about the NUL character.

5. The registry copies the descriptor, but binds each hook to the caller's original object so that a class-written language can use its own data. What a hook reads through that object is therefore live. The design's wording promised more than that.

## Fix intent

1. Versions of the semver and Go module schemes are ordered exactly whatever the length of their numeric pre-release identifiers; two different versions are never reported equal because of rounding.

2. A value of the wrong type is reported as its own problem and the rest of the check carries on, so one refusal still names every missing and inconsistent part.

3. Registration keeps every declared descriptor value that the caller's object answers, at every level, whether it is an ordinary property or a getter, and what is checked is what is stored.

4. A claim file name, source suffix or skipped folder name containing a NUL character is refused.

5. The guarantee is stated as it is, with no change of behaviour (decided by the user): registration fixes the description and which methods are the hooks; a hook's answer depends only on what it is given, and anything it remembers between calls must not change that answer. The unit contract's comments say so and a test shows the limit. The approved design of the earlier Story is not rewritten; this record corrects its sentence.

Each correction comes with a test that fails before it. Not part of this defect: a very large time limit, which belongs with the code that runs hooks in the next Story; the data model diagram generator; and how language descriptions keep up with new versions of languages and their tools.

## Citations

- **[[c1]]** `code` `src/workflow/language-coverage/version-comparers.ts:19-23`
- **[[c2]]** `code` `src/workflow/language-coverage/descriptor-check.ts:105-116`
- **[[c3]]** `code` `src/workflow/language-coverage/registry.ts:19-37`
- **[[c4]]** `code` `src/workflow/language-coverage/registry.ts:49-59`
- **[[c5]]** `code` `src/workflow/language-coverage/descriptor-check.ts:28-40`
- **[[c6]]** `code` `src/workflow/language-coverage/unit.ts:102-113`
- **[[c7]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S001/LLD.md:74` — "A stored unit is a deep-frozen copy with its hooks bound to the object they were given on, so a later change to the caller's object changes nothing."
- **[[c8]]** `code` `node_modules/semver/internal/identifiers.js:4-22`
- **[[c9]]** `stakeholder` `User decision on 2026-12-04: state the limit of what registration guarantees about hooks as a rule, with no change of behaviour`
