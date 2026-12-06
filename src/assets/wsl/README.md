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
