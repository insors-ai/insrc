# Shared language coverage foundation: design decisions

Recorded 2026-12-04, after the nine Story designs of Epic `56dbacf7c5b20de4` were drafted
(none approved) and their open points were settled one at a time. These decisions replace
anything in those drafts that disagrees with them. They are the input to the replacement
Epic definition, high-level design and Story designs.

## Decisions

### Review scope

1. **Snapshot.** A security review runs on a private snapshot of a defined scope: the latest
   commit plus the current content of the files the request names, committed or not. It is
   built under the daemon's own temporary folder and removed when the review ends. It is not a
   `git worktree`. Reason: a review needs a defined scope, and several agents may change the
   same repository in parallel.
2. **Only the snapshot is read** by the dependency audit, the languages' reading, the build
   tool sandbox and both code review rounds. The earlier change-detection of the live
   checkout is not needed.
3. **No indexing of snapshots.** The code on the working branch is already indexed. The code
   rounds use that graph, with file paths translated between the checkout and the snapshot.
   Findings are confirmed against snapshot files, graph answers must not hand a round a live
   path, a file the snapshot does not hold is marked out of scope, and the stale-index pause
   stays for the named files. Limit: the graph also holds other agents' uncommitted and later
   edits.
4. **Uncommitted lockfiles** are read only when the request names them. Otherwise a language
   that needs one stops the review and names the file.
5. Two agents editing the same named file: the snapshot takes it as it stands at the start.

### What is walked

6. **`.gitignore` decides what is skipped:** the repository's root and nested `.gitignore`
   files (not per-machine exclude files). A folder holding committed files is not skipped.
   The fixed skips (`.git`, `.hg`, `.svn`, `node_modules`, `.venv`, `__pycache__`) stay. The
   coverage report names skipped folders as not checked. An ignored folder with no committed
   files is never audited. Under the snapshot, ignored uncommitted content is present only
   when the request names it.
7. **Links** leading outside the repository, unresolvable, into a folder the walk skips, or
   named like a claimed file or marker, stop the review, except an uncommitted link that
   `.gitignore` ignores, which is skipped and named in the report.

### Languages

8. **Source file suffixes.** Each language declares them (a high-level design change).
9. **Version ordering.** The shared core builds semver, Go module and custom ordering only.
   Each language's own work adds its scheme (JVM adds Maven).

### Project tooling

10. **Platforms:** Linux, macOS and WSL2. WSL1 and native Windows are refused. The macOS and
    WSL2 proofs need real machines.
11. **WSL2:** the Windows drives are hidden wherever they are mounted, and it is tested that
    Windows programs cannot be started.
12. **Reach:** the network stays shared; other mounted disks and network shares are hidden on
    every platform (a tool on another disk has only its own folder readable); `.git` stays
    out of the private copy.

### Private packages and advisories

13. A private package is a dependency whose source the review cannot access: not in the
    repository and not available as a public-registry package.
14. **Private name patterns.** Each repository may list name patterns (for example
    `@mycompany/*`). A matching package is never sent, even from a declared mirror host, and
    is reported as not checked: source not accessible.
15. **Undeclared registries** keep the two not-checked reasons. Each such entry names the
    host and says it can be declared if it mirrors the public registry, and the report counts
    not-checked packages per host.

### Audit behaviour

16. **Cancellable.** Cancelling ends a running build tool and sends no further requests (a
    high-level design change).
17. **Stopped reviews** each keep their own record under `.insrc/artifacts/`.

### Proving a language

18. A language is declared complete only when every acceptance case passed and none was
    skipped, so it needs a live run with its tools. One successful run on one platform is
    enough.
19. Every acceptance fixture holds all the required cases; there are no declared exceptions.

### Other

20. The Story that adds the "Review" settings group also updates the VS Code panel and the
    JetBrains section; later settings in the group appear there.
21. The repository contents query keeps its full walk. Newly described languages get no
    package-tool commands in this Epic.

## Fixes needed across the drafted designs

- Language description (s1): one shipped list of language units, empty at first, readable by
  the contents query and the audit; a claim file name is an exact case-sensitive name or a
  single leading `*` suffix; a file name may appear in several claim rules, the first giving
  the default project kind; directory listings mark folders with a trailing `/`; report
  subjects are the project kind, `<ecosystem>:<name>@<version>`, the marker's ecosystem id,
  or `directory` / `link`; a coordinate's ecosystem is the advisory service's name for it;
  `declared-mirror` means the project's files replace the public registry, `other-registry`
  any other registry; test-file patterns match the repository-relative path; a hook reads
  files its tool wrote without following links, and tool requests run in the project folder.
- Every Story names and exports what it builds, so the audit and the acceptance suite can
  assemble the parts.
- The coverage report exports its text escaping.
- The advisory client's factory takes the transport; the permission gate's factory takes the
  permission reader.
- The sandbox design states that it records the bytes it copied.
- The walk design should reconsider the repository's existing ignore-aware file filter, which
  its first draft rejected before decision 6.
- The sandbox draft left one rejected alternative without a reason.

## Not yet verified

- That the advisory service's batch query accepts a package name without a version.
- The walk-time target on a large repository, and the cost of reading advisories one at a
  time.
- That bubblewrap with the drive protection works on WSL2, and that a macOS sandbox can meet
  the same guarantees (Apple marks its command-line sandbox tool as deprecated).
- How graph answers can be translated to snapshot paths for a read-only review session.

## Earlier artifacts

Epic `56dbacf7c5b20de4`: definition and high-level design approved, nine Story designs
pending. They stay until the replacements are approved and their removal is confirmed.
Decisions taken before these (no legacy support in the security review, the stop rule, public
packages only, git and tarball sources not checked) are unchanged.

## Added with the replacement high-level design (2026-12-04)

- The private copy uses the daemon's own temporary folder, not the newer managed temporary
  area first recorded in decision 1: that area's removal is disabled until a platform is
  qualified, so a copy there could not be removed.
- Performance targets, to be confirmed by measurement: a snapshot of a 50,000-file
  repository is written within 5 minutes, and a gather of it completes within 60 seconds.
- Submodule and large-file content is taken from what is on the machine; what is missing
  stops the review and says how to fetch it.

## Checked while redoing the Story designs (2026-12-04)

- The advisory service's batch query accepts a package name without a version: observed with
  well-known public package names. This closes the first item under "Not yet verified".

## Settled with the Story designs (2026-12-04)

22. **Fixed skipped folders:** `node_modules`, `.venv` and `__pycache__` are never entered, even
    when they hold committed files. Each is named in the report and does not stop the review.
    Accepted: code added or edited in a committed copy is not seen by the dependency audit.
23. **Local services:** on Linux and WSL2 the shared network also exposes the machine's abstract
    local sockets and loopback services to permitted project tools. Accepted; no separate network.
24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even
    if a program that deliberately detaches and leaves the private copy survives cleanup. It stays
    inside the sandbox. Accepted on macOS only, as an exception to "cancelling ends a running
    project tool", and the limit is stated to the user.
25. **Tools installed in a home folder:** the sandbox may read, read-only, only the one folder that
    holds the installed tool version (the parent of its `bin` folder, otherwise the folder holding
    the program), never a folder that lies directly under a home folder. The rest of home stays
    hidden. Accepted as an exception to "project tooling cannot read home folders"; anything stored
    inside that one folder can be read.

## Cross-review of the Story designs (2026-12-04)

- The read-blocking rule given to the review session must be written `Read(//<absolute path>/**)`.
  Observed: with one leading slash it blocks nothing. Observed: with each rule passed as its own
  argument, paths with spaces or commas are blocked, and parentheses, brackets and `*` are blocked
  when escaped with a backslash. A path containing `?` was not blocked when escaped.
- Where git keeps a submodule's store (observed 2026-12-04, git 2.53.0): a repository that already
  existed in the working tree and was added as a submodule keeps its own `.git` folder there, with
  nothing under the enclosing `.git/modules`; in a linked working tree a submodule's store lies
  under that tree's own git folder (`worktrees/<name>/modules/<submodule>`).

## Version drift (2026-12-04)

26. **Unknown file format versions are refused:** each language lists the lockfile and manifest
    format versions it can read. The shared framework treats any other version as not checked and
    names it. Where a file states no format version, the language's reader refuses anything it does
    not understand. Accepted: a new tool release leaves affected projects not checked, and stops
    their security reviews once the stop rule runs, until the language support is updated and
    shipped. Not yet in the approved designs or in the built `s1` code.
27. **Default commands depend on the tool version:** each language lists its default typecheck and
    test commands for each tool version it supports. The framework asks the installed tool for its
    version, and a version that is not listed gets no default. A command set for the repository
    still wins. Accepted: more work for every language, tools have to be run to find their version,
    and a new release leaves repositories without a default until an update ships. Chosen over one
    default per language. Not yet in the approved designs.
28. **Where a tool is asked its version:** inside the repository, by the build gate, where it will
    run the commands. Accepted: when a build starts, which today runs nothing from the repository,
    asking may run the repository's own code or download a tool. Only the build gate asks.
29. **Unfamiliar lock-like files:** when a file that no language reads and the shared list does not
    know, whose name looks like a lockfile, sits in a project's folder, that project is not checked
    and the file is named. Accepted: an unrelated file with such a name leaves the project not
    checked, and stops its reviews once the stop rule runs, until it is removed or listed; a new
    name that does not look like a lockfile still gets through. Not yet in the approved designs.
30. **Which names look like a lockfile (2026-12-05):** each language implementation decides, by
    declaring the file-name patterns of its own lockfiles. There is no shared rule. A pattern
    applies to files in that language's project folders. Accepted: a language whose patterns miss
    a new name lets that name through.

## Language delegate handlers (2026-12-05)

31. **The review framework takes no language decisions:** each language provides delegate
    handlers that (a) given a change set, return the files relevant to that language; (b) given a
    repository, return the search regexes; (c) given a file, answer whether it is relevant.
    Not yet in the approved designs or in the built `s1` code. The `s11` design and its two
    amendments are held unapproved because of this. Open: how an ecosystem with no language
    handler is detected.
32. **The search regexes find file paths, and follow the installed tools:** the patterns say
    where a repository's files for that language are. They may differ by tool version, so the
    language handler inspects the tools and versions actually installed and, where it needs to,
    calls the LLM to generate the patterns, and stores them. This replaces the limit in decision
    28 that only the build gate asks a tool its version. Open: how a tool is inspected without
    running repository code unasked, how generated patterns are checked, and where they are kept.
33. **How a handler inspects tools:** by default the machine's installed tools are asked from
    outside the repository, and versions the repository pins are read from its files as text.
    Where the repository allows project tooling, its own tool is also asked inside the sandbox.
    The build gate still asks directly in the repository (decision 28). Accepted: more to build,
    it depends on the sandbox of Story s6, and without permission or on a platform not yet
    proven the repository's pinned tool is never run.
34. **Pattern groups with defaults:** each language's metadata declares its pattern groups, each
    with default patterns. Generated patterns may add to a group and may also change or replace
    its patterns, since a new tool version can need completely different ones. This differs from
    the offered option that generated patterns only add: a wrong answer can now narrow what is
    matched. Each addition is checked as a valid pattern and the report lists the generated
    patterns used. Open: what happens to files the defaults match and the new patterns do not.
35. **Files that would drop out hold the review:** when a file the default patterns match is not
    matched by a generated group, the report names it and the language reports the project not
    checked until the user approves the new group. The approval is remembered for that tool
    version. Accepted: a repository with leftover files after a tool change stops until they are
    approved or deleted.
36. **Generated patterns are kept per repository, for a set of languages:** patterns and their
    approvals are stored in the repository's own entry in `~/.insrc/repo-config.json`, by
    language and tool version. A repository can hold several languages (this one has TypeScript
    and Kotlin), so the schema holds a set of language definitions, each with its own pattern
    groups, tool versions and approvals. New patterns are generated when a tool version has none
    stored, when a language's default groups change in a release, or on request. Accepted: each
    repository and machine generates and approves for itself. Open: build commands where two
    languages share one folder (the `s7` design gives no default commands there).
37. **Each language builds its own generation prompt:** the language handler works out from the
    project configuration which of its tools are in use, checks those tools and versions (as in
    decision 33), and builds the LLM prompt itself, including what it shows of the repository.
    The shared framework takes no language decision in it. Consequence: what leaves the machine
    in that prompt is each handler's choice, so keeping credentials out of it is an obligation
    on every handler, to be checked by the acceptance suite; no shared filter is designed.
38. **A language that is not fully supported is an error:** if support for a language is not fully
    built, the review framework throws an error. There are no interim shortcuts such as
    detection-only or partial handlers (the offered detection-only handlers were rejected).
    Reading to be confirmed: the whole review fails, rather than listing that language as one
    unchecked entry, and a handler missing any required part is refused the same way.
    Open: how the framework notices a language that has no handler at all.
39. **Every file must be accounted for:** (option A) each file must be claimed by a language
    handler, ignored by `.gitignore`, or match a pattern the user has approved as "not source"
    for that repository. Anything left over raises an error naming the files, so a language with
    no handler cannot pass unnoticed and the framework never decides what a file is. This takes
    the place of the shared ecosystem list as the way unsupported languages are noticed.
    Assumption: the approved patterns are stored per repository like the other approvals
    (decision 36).
40. **Languages sharing a folder:** (option A) the build gate runs each language's own type check
    and tests, all of which must pass, and reads each result in that language's format. Repository
    settings can override the commands per language. This replaces the approved s7 rule that a
    shared folder gets no default commands.
41. **The build gate follows the same rule:** (option A) the gate no longer guesses a project type
    from a fixed list of root files or uses built-in default commands; a root no language claims is
    an error. Commands the user has explicitly set in the repository settings still run. Timing:
    no language is built yet, so the gate switches over only after TypeScript support is fully
    built; this moves that part of s7 out of the foundation epic's current order.
42. **Analyzer and package tool:** (option B) the package tool raises an error for an unsupported
    language; the analyzer keeps working and marks the test status of those files as "unknown".
    Neither guesses. As with the build gate, the change waits until TypeScript support is fully
    built. This replaces the approved rule that both keep their current behaviour until each
    language is migrated.

Convergence of decision 31 ends here. Next: revise the epic definition, then the high-level design,
then the affected story designs. Assumption to carry into the definition: a review that fails with
an error still keeps its record naming the reasons.
43. **Replacement epic:** (option A) the definition cannot be changed in place, so a new
    foundation epic is written from the original spec and decisions 1–42. Its first Story reworks
    the Story s1 code already in the repository. Epic `e2b0c8b9b30b6a93` keeps s1's build records
    as history; its s11 design, the two amendments and the s2 plan are not approved.
44. **Folders never entered:** (option A) only the source-control folders stay shared; each
    language declares any other folder that is never entered, even when it holds committed files.
    This replaces the shared `node_modules` / `.venv` / `__pycache__` list of decision 22.
    DEF-6f54a58a76056a76, written before this, is replaced by a new definition.
45. **How far a never-entered folder reaches:** (option A) a folder a language declares is skipped
    only inside that language's own projects. Where another language shares such a project folder it
    may still look inside, and files there that no language claims count as skipped and named. A
    folder of the same name elsewhere is not skipped by that rule.
46. **The two unproven assumptions:** (option A) the design proceeds now. Each sandbox platform stays
    refused until proven on real machines. The Story on following tool versions trials generation
    against a real model before generated patterns are relied on; if the trial fails, its design is
    reworked.
