# WSL V1 codec assets

`wsl-v1.schema.json` defines the ten sc1/sc2 data contracts from HLD r4 and
S1 LLD r2 of Epic `b96c401021db48d8`. `wsl-v1.vectors.json` contains synthetic,
literal examples for independent Node/JVM/Shell implementations. The existing
asset copier ships both files; consumers must retain the schema and transport
validation together.

The schema root is a definitions catalog, **not** a standalone validator. Select
the expected contract by its exact name, for example
`urn:insrc:wsl:v1#/definitions/WslSelectionV1`. Never choose a different contract
because validation failed. `schemaCases` supplies the complete value, schema
name and expected `valid` result for each case; every consumer must run that
corpus using its actual schema engine as well as the raw lexical cases.

The draft-07 schema rejects additional fields and coercion/defaults. Raw JSON
also requires a 1–65,536 byte UTF-8 message, no BOM, unique decoded object keys,
Unicode scalar strings, exact safe integer numeric values, and nesting at most
16. Whitespace, property order and legal JSON escapes are accepted. Fractional
values that JavaScript would round to an integer are refused before validating
the decoded object. Other languages must enforce these lexical checks too;
validating an already parsed object loses duplicate-key and numeric precision
evidence.

Profile/capability identifiers are bounded tokens; installation/enrollment/boot
identities use canonical lowercase UUID syntax; digests are lowercase SHA256.
SID decimal authorities and subauthorities have no leading zeros and are bounded
to unsigned 32-bit values. Authorities at or above 2^32 use `0x` and exactly twelve
hexadecimal digits, up to the 48-bit authority maximum; one to fifteen
subauthorities are required. Parsing never silently normalizes an identity.
Linux paths must be absolute, non-root paths without empty, `.` or `..` segments
or ASCII control characters. Patterns use explicit end-of-input assertions rather
than `$`, whose handling of a final newline differs between regex engines.
Unicode line separators remain data in permissive text/POSIX path fields, while
they are rejected in restricted identifiers and digests. This checks spelling only; actual filesystem, registration,
SID/user ownership and opened-handle identity require later live verification.
Windows distribution names remain data, including spaces and Unicode, never
shell commands. Schema `unavailable` and `actorsClosed:false` are preserved,
not replaced with successful or absent observations.

Decoded grants and digest references are **unverified data**. This task does not
authenticate signatures, advance anti-replay floors, reserve an installation,
select or launch a daemon, or qualify Windows/WSL. Those operations belong to
later approved tasks. No native support or production policy is enabled here.

## Measured subjects (S1/t2)

`wsl-fingerprint-v1.schema.json` describes private, closed S1 input records;
resolve its external `urn:insrc:wsl:v1` references using the original schema.
`wsl-fingerprint-v1.vectors.json` contains complete independent Python-generated
canonical strings and SHA256 results, including Unicode key ordering and link
topology. Neither schema is an execution or trust decision.

Encoding reuses the pure `src/design/corpus/canonical.ts` serializer. Keys sort
lexicographically by UTF-16 code units; array order is retained unless the
specific input below defines a set. Strings preserve scalar Unicode without
normalization, using JSON escaping. WSL inputs allow only exact safe integers;
negative zero encodes as zero. Raw JSON has the original strict lexical checks,
with a 1 MiB limit for these local inventories and the same maximum depth of 16.
Data objects must have enumerable data properties and no getters, `toJSON`,
symbol properties, sparse arrays or cycles. The canonical UTF-8 has no BOM,
whitespace or trailing newline. This is insrc canonical JSON, not a claim of RFC
8785 compatibility. Hash input is **UTF8(domain + U+0000 + canonical JSON)**.
Domains are `insrc.wsl.execution-subject.v1`, `insrc.wsl.environment.v1`,
`insrc.wsl.tree.v1`, and `insrc.wsl.<kind>-envelope.v1` for the six explicit
external envelope kinds. Results carry an owned deeply frozen value, exact
canonical string and lowercase hexadecimal fingerprint.

| Input | Ownership and identity |
| --- | --- |
| Execution subject | One candidate owns source commit, lock/archive/manifest and frozen admission-policy digests, pinned Linux/Node target and eleven required tree digests: source, Node, npm, native modules/libraries, helpers, build output, protocol, schemas, clients, compiler inputs and tool inventory. Digests come from measured bytes, never a claimed version alone. |
| Tree | One root owns its measured mode and a complete set of relative POSIX entries, sorted by path. Files bind exact byte size/SHA256/mode; directories bind mode; symlinks bind exact target spelling without traversal; hardlinks name their lexically first regular-file representative. Every intermediate directory must be present. Duplicate paths, invalid paths and children under a file/link refuse. |
| Environment | One selected profile binds stable owner/registration/user/home and host/WSL/kernel/distro/architecture/filesystem/capability observations, glibc, backing identity, filesystem UUID, normalized mount topology and storage/tool-policy digests. Mounts sort by canonical absolute target; option sets sort by UTF-16 order. Duplicate targets/options refuse. |
| Live observations | Boot and selection routing/generation are required and validated before being explicitly removed from the stable environment subject. Exact profile/generation remain separately bound by the shared grant/evidence contracts; removing them here does not permit a different target or fixture scope. Boot/peer checks, process and mount ids, device numbering, free space, counters and designated fixture installation identities remain independently checked live records; they are not extra fields silently ignored by these closed inputs. Fixture-to-installation/mount mappings and current anchor policy remain obligations of the later runner/admission owners. |
| External envelopes | Installer, qualification, activation, evidence, approval and delivery records have separate domains and stay outside their own execution subject. Envelope fingerprinting checks lexical/canonical data only; signature/schema/role/floor checks belong to later tasks. A digest or `actorsClosed` claim alone grants nothing. |

`measureWslFileV1` hashes caller-owned byte snapshots; the later inventory runner
must perform complete enumeration, stable descriptor-relative reads and native
ownership checks. No disk walker, host probe, signature verifier or admission
hook is introduced here. Inventories do not automatically omit files: owners
must keep external authorization/evidence outside measured payloads to avoid
self-reference. An empty component tree is explicit partial-candidate data,
not proof that a required runtime/component exists. Changing any measured later
output or policy changes the candidate fingerprint and requires affected earlier
cases to run again against final bytes. External production activation must name
the unchanged subject; no post-test policy edit or public-enable flag can be
added to the closed subject or turn old evidence into proof of a new candidate.
