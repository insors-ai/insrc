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
47. **Approvals are per repository and language** (2026-12-07): an approval to drop files belongs to
    the registered repository and the language, not to a tool version, because a repository is
    unlikely to use several versions of one tool. It records the files the person accepted. New
    patterns ask again only when they drop a file not already approved. This replaces the part of
    decision 35 that remembers the approval for a tool version. A person can see the approved files
    and undo the approval.
48. **Approving the drop is enough** (2026-12-07): a file whose drop a person approved counts as
    accounted for. The review does not stop for it, and the report names it as skipped because the
    drop was approved. No separate "not source" approval is needed. This adds a fourth way to the
    three in decision 38.
49. **An undone approval is not given again by the card** (2026-12-07): the chat card leaves out
    files whose approval a person undid. They can be approved again only in the Review settings
    screen, and the build keeps failing until then. The settings therefore remember which files
    were undone.
50. **Choose the repository in Review settings** (2026-12-07): the screen shows a dropdown of the
    registered repositories, and the person picks one to review and approve its settings.
51. **JetBrains is parked** (2026-12-07): the Review settings screen and the approval prompt are
    designed and built for VS Code and the terminal UI only. JetBrains follows later and is not a
    gate for these Stories.
52. **One approval flow, raised by the daemon** (2026-12-07): when a build needs a language set up
    or its dropped files approved, the daemon raises one approval request. The person answers it in
    the VS Code chat card or the terminal UI prompt, and the daemon then sets the language up and
    approves the waiting files, leaving out undone ones (decision 49). No client builds the request
    from the agent's output, and no agent-facing tool answers it.
53. **Build commands are blank unless the user sets them** (2026-12-11): registration stops writing
    default commands from the project type, and defaults already stored are cleared (an entry whose
    three values exactly match the old default table). Every stored command is therefore the user's.
    A supported language with no command set uses its own commands for the installed tool version.
54. **Your own commands run without language setup** (2026-12-11): commands the user set run even
    when the language is not set up; the result notes what is waiting. Setup is required only where
    the build needs the language to choose the commands.

55. **Approvals of deleted files stay until someone cleans up** (2026-12-11): an approval to leave a file out is of its path and is kept when the file is deleted or recreated (switching branches makes files come and go). A cleanup the user triggers by hand removes the approvals of files that no longer exist. The cleanup is a daemon method plus a button on both Review settings screens (VS Code, terminal UI) that lists the files first and asks to confirm. Not yet in the designs: needs a new writer change in s1 (HLD amendment) and the method and button in s6; to be written in together with the other open choices.
56. **Old tool versions are left out of the pending list, and the cleanup removes them** (2026-12-11): the list of files waiting for approval shows only files the tool version now in use would drop; saved patterns of a version no longer in use are not listed. The same manual cleanup (decision 55) also removes those saved patterns, so it removes approvals of deleted files and saved patterns of versions no longer in use. If the old version comes back, its patterns are generated again. Not yet in the designs; batched with decision 55 (s1 writer change, s6 list and cleanup).
57. **Pending approvals are shown grouped by pattern; every pattern is gitignore-style** (2026-12-11): the Review settings screen lists pending files in groups, one row per pattern with its language, tool version and file count, files shown on demand, approve or undo per group or per language (replaces s6 open question 3: no tick boxes). A group is approved as the files it drops, each still stored as a path. The language's own patterns (defaults, generated ones and lockfile look-alikes) change from regular expressions to gitignore-style patterns, matched with the `ignore` package like the not-source patterns, so the whole screen uses one familiar syntax and behaves like a gitignore editor. Reworks s1 (description checker, descriptor fields), s3 (what the model may generate, validity checks, prompts), s6 (grouped screen) and the HLD sc1 wording; no code outside the language-coverage designs holds such patterns yet. '!' negation is allowed in language patterns (decided 2026-12-11): later lines win, the screen shows the order, and generated patterns are checked the same way. The not-source patterns still refuse a leading '!'.
58. **An outdated save is refused** (2026-12-11): a change to the private-name patterns, registry mirrors or Not source list carries the list it was based on, and the writer refuses it when the stored list differs ("changed elsewhere, reload"), writing nothing. This replaces "the later save wins" (s6 open question 7). Not yet in the designs; batched with 55-57 (s1 writer, s6 screens).
59. **Regenerate runs in the background, with no Stop button** (2026-12-12): pressing Regenerate starts the run in the daemon and returns at once. The person can leave the screen and come back later to see the result. The screen shows the run as running, finished or failed (with the reason); a second request for the same repository and language while one runs is refused as busy. There is no cancel control and no time limit set by the screen. A stored pattern changes only when a run finishes; a failed run leaves the stored patterns as they were. Replaces s6 open question 8. Not yet in the designs; batched with 55-58 (s6 method and screens; the settler's own bounds are s3's). The run state lives in the daemon's memory, so a daemon restart ends a running run and the screen shows no run (confirmed by the user 2026-12-12; storing the run to show 'interrupted by a restart' was rejected).
60. **No socket-level check on the Review settings methods** (2026-12-12): the four daemon methods behind the screens (read, apply, preview, regenerate) keep the written rule only, as the other daemon methods do. A same-user agent could pass any check the daemon can make, so a token would give a false sense of protection. The protection is visibility: every approved file is skipped as 'approved-drop' and named in the report with its approval date, and the tooling permission is a visible setting. The person's own action on the screen or chat card is the approval; the in-chat yes is the rule for agents approving design artifacts, not for these screens. Replaces s6 open question 9 (and the matching s12 question).
61. **Advisory sources are delegates, and fixed inputs are configurable** (2026-12-12): the advisory lookup is no longer one service fixed in the code. Like a language, an advisory source is a delegate (a validated description plus required handlers) held in a registry shipped with each release, so a better source can be added, replaced or removed in a later release without changing the framework. OSV is the first one. A source's address and similar inputs are daemon settings (in the settings catalog), not constants. As a general rule, an input of the review that points at the outside world or sets a limit is configurable (the gathering limits of s4 already are). Reworks s7 (advisory service becomes the registry and the OSV delegate), s9 (the audit asks the registry), s10 (the stand-in transport becomes a stand-in delegate) and the HLD sc10 wording; replaces s7 open question 5. Several sources combine strictly (decided 2026-12-12): a dependency is clean only when every enabled source answered and listed nothing; findings from any source are all reported; a source that cannot answer makes the dependency unavailable and names the source. The list of enabled sources and each source's address are daemon-wide settings in the settings catalog, OSV on by default (decided 2026-12-12), not per repository. Not yet in the designs; batched with 55-60.
62. **A file whose path cannot be passed safely is named as left out** (2026-12-12): in the security review's private copy, a file whose path holds '?', '{', '}' or a backslash is listed as left out with that reason and the review goes on; it does not fail the review. Replaces s8 open question 3.
63. **The security bootstrap has no cancel control** (2026-12-12): like Regenerate (decision 59), a bootstrap runs in the background and the person sees the result later. Only its time limit and stopping the daemon end a run; a run that ends that way leaves no flag and is tried again at the next start or approval. No Cancel button in either client. DEF criterion ac10 ('the person can cancel') is worded the other way and needs the definition-amendments feature or a note.
64. **The security bootstrap's time limit is 60 minutes** (2026-12-12): a local model is involved, so a run may take long. The limit is a daemon setting (proposed key `review.bootstrap.timeoutMinutes`, default 60), in the settings catalog. A run that passes it leaves no flag. Replaces s12 open question 10 (limit and key not chosen).
65. **A language that fails three bootstraps in a row is no longer retried automatically** (2026-12-12): after three failures in a row for the same repository and language, the bootstrap is not tried again at daemon start or approval. It starts again when the language's own version changes with a release, when the person approves something for that repository, or when the person asks for it by hand; the Review settings screen shows 'set-up failed, not retrying' with the reason. Replaces s12's 'retried at every start and approval, no back-off'. Clarified 2026-12-12: 'approves something for that repository' means an approve or undo that names the language; it clears that language's count only, not other languages'. S1's design (rev 5) holds the stored failure count; s12 still to follow.
66. **A set-up approval request waits five minutes, as a daemon setting** (2026-12-12): the wait stays at the standard five minutes and becomes a daemon setting so it can be raised. A person who is away is asked again by the next build. Replaces s12 open question 2.
67. **The not-source rule is the shared pattern check** (2026-12-12): a not-source pattern is refused when it is empty, only blanks, a `#` comment line, holds a line break or NUL, or starts with `!`; a literal `#` file name is written `\#name`. One rule, written once (S1 `checkPattern`); S4 and S6 wording follows it.
68. **The tool versions in use are recorded at each settlement** (2026-12-12): when a language's patterns are settled for a whole repository, the daemon notes in that language's settings record which tool version keys it saw. The pending list and the cleanup of decisions 55 and 56 read that record and run no tool, so they are only as fresh as the last settlement. Checking again when the screen opens and ageing out unused versions were rejected.
69. **The review report names the advisory sources asked and their addresses** (2026-12-12): so that an address pointed elsewhere, which could make every package look clean, is visible to the reader. S7's results already carry them; S9 passes them on and S5 prints them. A shorter report without them was rejected.
70. **Private name patterns are gitignore-style and checked on save** (2026-12-12): decision 57 ("every pattern is gitignore-style") covers them too; a second syntax was rejected. They are matched with the `ignore` package against the package name, ignoring case, after the ecosystem's name folding. Neither `ignore` nor git rejects a broken pattern (it silently matches nothing, which would send a private name), so the shared check of decision 67 is extended for private names: only letters, digits, `@ / . _ - : ~ + *`, not made of `*` alone, at most 256 characters. The Review settings screen refuses a failing pattern with the reason; an already stored one still makes would-be lookups unavailable. As in gitignore, a pattern without `/` matches any part of a name (`core` also covers `@angular/core`). Not yet in the designs: replaces S7's own `*` matcher and adds the save check to S6.
71. **"Generate again" is how a failed set-up is retried by hand** (2026-12-12): a successful Regenerate clears the language's failure count, and the set-up itself runs at the next daemon start or approval. A separate "Try set-up again" button that runs the whole set-up at once was not chosen. This settles "asks for it by hand" in decision 65. S6's design already does this; its open question on it is closed by this decision (marked in the design at the sanity check).
72. **A stopped review does not list the vulnerabilities it found** (2026-12-13): a stopped review gives no findings, and the detail file holds the reasons and the coverage only. A package that matched an advisory shows as 'audited'; it is seen after the cause of the stop is fixed and the review is run again. Listing them in the detail file, marked as found before the stop, was not chosen. The one case already in the design stays: when one advisory source cannot answer for a package, that package's entry names what the other sources listed for it. S9's design already does this; its open question on it is closed by this decision (marked in the design at the sanity check).
73. **The acceptance suite checks that every required package manager or build system has an example**
    (2026-12-13): a language passes its required list to the suite's run, and the suite fails, by name, any
    entry on the list that has no example. It does not check that the list itself is right. Leaving this to
    each language's own test was not chosen. S10's design is re-run with it, with a change to the shared
    contract sc13.
74. **A check whose call to a configured model fails is reported as skipped** (2026-12-13): the acceptance
    suite reports it as skipped, with the model's error, following S10's acceptance criterion for a service that
    is not available; the language is not declared complete either way. A model that answers but leads to a
    wrong result is still 'failed'. Keeping it as 'failed' was not chosen. S10's design still says 'failed':
    its error case, its open question and its tests are changed at the sanity check.
75. **A set-up run cut off by its time limit counts as a failure** (2026-12-13): it counts against the language
    that was being set up when the time ran out, as one of the three of decision 65. Stopping the daemon does not
    count. This narrows decision 63, under which a run ended either way was simply tried again. Not counting it
    was not chosen: a language that never finishes would use the whole limit at every daemon start.
76. **A set-up failure caused by a model that cannot be reached is not counted** (2026-12-13): when the call to
    the model fails (no connection, model not installed, the request errors), the language's set-up does not
    count as one of the three failures of decision 65. It is tried again as usual and writes no flag. A model
    that answers but gives patterns that fail the checks still counts, as does a run cut off by its time limit
    (decision 75). S3's design has to report "model unreachable" separately and S12's has to skip the count.
    Counting it was not chosen: three daemon starts with the local model off would stop every language.
77. **A build shows no approval card for a language that has stopped retrying** (2026-12-13): after the three
    failures of decision 65, a build that needs the language says the set-up failed, gives the last reason and
    names "Generate again" in Review settings. A card offering another try was not chosen: with unreachable
    models no longer counted (decision 76), three failures mean something is wrong that a retry would not fix.
78. **A language whose tool check fails is treated as used and failed** (2026-12-13): when a language's
    inspection of tools and versions crashes or returns a malformed answer, insrc cannot tell whether the
    repository uses the language. It counts as in use and as one of the three failures of decision 65, a build
    that needs it fails, and the reason is shown. Not counting it was not chosen: this is a fault in insrc or in
    reading the repository, not a passing outage, and coverage is never skipped silently.
79. **A request the model server rejects for its content counts as a failure** (2026-12-20): when the model
    can be reached but the server refuses the request itself (for example a prompt that is too long), the
    set-up counts it as one of the three failures of decision 65, like a bad answer. Only a model that cannot
    be reached is left out (decision 76). This reads decision 76's words "the request errors" as a call that
    fails to go through, not a request the server refuses. Not counting it was not chosen: the same request
    would be refused again at every daemon start.
80. **An incomplete listing of the review's scope is an error, not a shorter list** (2026-12-20): when part
    of the repository cannot be listed (an unreadable folder, a failed git listing at the root or in a nested
    clone), the gatherer's `scopeFiles` rejects with `ScopeWalkIncomplete` instead of returning the files it
    could see, so a regeneration is never judged on a list with files missing. Returning the shorter list was
    not chosen: the caller would have to notice the gap. Links and non-regular files are not in the list and
    do not cause the error. This is S4's design as written (rev 5).
81. **A bad gathering setting gives the default and a logged warning** (2026-12-20): the gatherer's two
    settings (the time limit on a language's file sweep, default 120 seconds, and the size limit on one file
    read, default 64 MiB) fall back to the built-in default with a logged warning when the stored value is
    unusable (not a positive number, or not a number), as the daemon's other settings do. Failing the gather
    with an error naming the setting was not chosen: a typo would stop every review. This is S4's design as
    written (rev 5).
82. **The acceptance suite's case list and a language's examples must match exactly** (2026-12-20): an
    example whose name is not on the required list fails, a listed name with no example is reported as
    `<name>:layout`, and names are compared with letter case. Allowing extra examples was not chosen: a
    misspelled case name would pass unnoticed. This is S10's design as written (rev 3).
83. **The no-credentials-in-prompt check must state whether a prompt is expected** (2026-12-20): each
    example for that case says whether the language is expected to build a prompt. A language that builds no
    prompt passes only when the example says none is expected, so the check can never pass having proved
    nothing. Skipping the check when no prompt is built was not chosen: a language that failed to build a
    prompt it should have built would be skipped, and a skipped case blocks completeness. This is S10's
    design as written (rev 3).
84. **A source that does not cover an ecosystem is not asked for it** (2026-12-20): an advisory source that
    declares it does not serve a package's ecosystem is left out for that package, and the package is
    unavailable only when no enabled source covers its ecosystem. A source that fails to answer for an
    ecosystem it does cover is a failure, as before. Counting a not-serving source as failed was not chosen:
    an npm-only source would make every Python package unavailable. This is S7's design as written (rev 2).
85. **"Generate again" waits in the same one-at-a-time queue as set-up runs** (2026-12-20): model calls
    never overlap, so a Generate again from Review settings is queued behind a running set-up (which can take
    up to its time limit, decision 64) and the screen shows that it is waiting. Leaving it outside the queue
    was not chosen: it would let two model calls run at once against the project's serial-call rule. Owed:
    S12's design (the queue, its status for the person) and S6's design (the waiting state on the screen).
86. **A build does not wait for a language set-up** (2026-12-21): when a build needs a language that has not
    been set up for the tool version in use, the build fails at once with a message that the language is not
    set up and to try again, and the set-up runs on its own through the same queue, approval request and time
    limit as any other. Waiting inside the build was not chosen: the build could not cancel the run and might
    wait up to the time limit, or longer behind the queue of decision 85. Owed: S11's design (no awaited run)
    and S12's (the run is started without being awaited, and what it answers for a build).
87. **A language's default commands are listed by version range, written as package dependencies are**
    (2026-12-21): each entry names a tool and a range made of `=`, `>`, `>=`, `<` and `<=` (several together
    must all hold), for example `>=1.22 <1.23`, so matching never guesses. The range is judged with the
    language's own version ordering. A version that no range covers gets no default. Two ranges of one tool
    that overlap are refused when the language is registered. Exact text matching and prefix matching were
    not chosen. Owed: an sc1 amendment for the command list, S1's second revision (the field and its checks)
    and S11's design (the matching rule).
88. **No feature switch for the registry-driven build gate, package tool and analyzer** (2026-12-21): the
    security review framework is not integrated yet, so no flag is needed. S11 is built after TypeScript
    support is fully built, and from then the new behaviour is simply the behaviour; the order of work
    replaces the switch. The build gate, package tool and analyzer are in use today, so S11 must not be
    built or merged before that. A list-presence test and a separate switch were both not chosen. Owed:
    S11's design re-run without the switch (with decisions 86 and 87).
89. **The security review is exposed only through the code review framework, and lies dormant until that is
    integrated** (2026-12-21): the build gate, package tool and analyzer are in use today; the security review
    is not. It gets no entry point of its own. Once the code review framework is integrated, the build gate
    checks for security review evidence; that check belongs to the integration work, not to this Epic. The
    standalone `insrc_security_review_step` tool is still registered today. Owed: S9's design (no standalone
    entry point; how the request and the detail file reach the caller follows the code review framework).
90. **One flag, `REVIEW_ENABLED`, keeps the security review parts dormant** (2026-12-21): while it is false,
    their entry points do nothing: the security review step, the set-up at repository registration and at
    daemon start, and the Review settings methods and screens. It is turned on once the full review framework
    is integrated. My reading, to be corrected if wrong: it is one flag in one place, off by default, not a
    per-repository or user setting; and a call to the security review while it is off answers "not enabled",
    so it can never be read as a clean review. Decision 88 still holds for the build gate, package tool and
    analyzer. Owed: the S6, S9 and S12 designs.
91. **The build gate can run a language set-up while `REVIEW_ENABLED` is false** (2026-12-21): the flag covers
    the security review only. No set-up runs at registration or daemon start while it is false, but the build
    gate starts one when it needs a language to choose its commands, so the gate works fully either way.
    Turning set-up off everywhere was not chosen: projects without commands of their own would have no build
    or test check until reviews are enabled. Owed: the S11 and S12 designs.
92. **The set-up controls of Review settings stay available while `REVIEW_ENABLED` is false** (2026-12-21):
    pattern approvals with their undo, and "Generate again", are shown and work, because the build gate's
    set-up depends on them. The review-only settings (project tooling permission, registry mirrors, private
    package name patterns, not-source patterns) stay hidden until the flag is on. Hiding the whole screen was
    not chosen: a language that failed three times could not be retried by hand. Owed: S6's design.
93. **Each project kind states its package manager** (2026-12-21): a language's description carries the
    package manager for each project kind it declares, and the package tool reads that field. Taking the
    manager from the project kind's name was not chosen: a language naming its kinds differently would fail
    without saying why. Owed: the sc1 amendment of decision 87 carries this field too; S1's and S11's designs.
94. **In every language, a folder with its own project file is its own project and is checked** (2026-12-21):
    a nested `tsconfig.json`, `go.mod`, Cargo workspace member, Maven or Gradle module or `pyproject.toml`
    must not slip past the build gate because the root's check does not cover it. Each language says which
    files mark a project, and the shared acceptance suite has a required case for nested projects, so every
    language epic proves it. Requiring it of TypeScript only was not chosen. My reading: as today, the gate
    checks at least every project that owns a changed or test file. Owed: S10's required case list, S11's
    design.
95. **A review on a private copy does not update the record of tool versions in use** (2026-12-21): only a
    settlement over the real repository writes the record of decision 68; a review reads it and leaves it
    alone. Recording from the copy was not chosen: the copy holds no uncommitted unnamed file, so a version
    in use could drop off the record, hiding its pending approvals and offering its saved patterns to the
    cleanup of decision 56. Owed: the S9 design, and S3's or S4's settlement contract.
96. **Undoing an approval does not reopen completed reviews** (2026-12-21): an undo affects later runs only,
    and there is no retrospective analysis of reviews already completed; the finished report already lists
    each file dropped on approval. Marking earlier reviews out of date was not chosen. This is S6's design as
    written.
97. **A Generate again run has the same time limit as a set-up run** (2026-12-21): both wait in one queue
    (decision 85), so without a limit a stuck Generate again would block every later set-up, including those
    builds need, until the daemon is restarted. It uses the same setting as decision 64 (default 60 minutes).
    This changes decision 59's "no time limit". Leaving it without a limit was not chosen. Owed: the S6 and
    S12 designs.
98. **Each language lists its package manager's commands in its own description** (2026-12-21): the
    package tool reads them and holds none of its own for a language, so adding a language with a new
    manager (Maven or Gradle, say) needs no edit to the tool. Having each language's epic add the
    commands to the tool was not chosen: it is a tool edit for every new manager. Owed: an sc1 amendment
    for the commands, S1's design (the field and its checks) and S11's design (the tool reads them).
99. **A manager named by the caller keeps working before its language is supported** (2026-12-21): the
    package tool keeps today's commands for pip, pipenv, poetry, go and cargo and uses them only when the
    caller names the manager. A language that lists that manager's commands takes over, so adding the
    language needs no tool edit. Nothing is detected from them. Removing them was not chosen: something
    that works today would stop. Owed: S11's design.
100. **Review settings opens as an editor panel in VS Code** (2026-12-21): a tab in the editor area, like
    the repository configuration panel, not a sidebar view. Its mock-up also shows the view that ships,
    with `REVIEW_ENABLED` off. Owed: S6's design.
101. **The set-up request does not say "for security checks"** (2026-12-21): the card and the terminal
    prompt say "Set up <language>", because while the security review is dormant it is the build check that
    needs the set-up. Owed: S12's design.
102. **A review can add files to the list waiting for approval but never removes any** (2026-12-21): a
    review settles patterns on its private copy, which leaves out uncommitted files that were not named, so
    the copy cannot tell that a listed file is gone. Only a settlement over the real repository removes a
    file from the list. Letting the review rewrite the list, to be filled back by the next build or set-up,
    was not chosen. Owed: S3's design; S9's open question on it is closed by this decision (marked in that
    design at the sanity check).
103. **A review can add a tool version to the record of versions in use but never removes one** (2026-12-21):
    a version that a review is the first to see is recorded, so the files it drops show in Review settings'
    pending list while the review waits for them. Only a settlement over the real repository removes a version.
    This changes decision 95, under which a review left the record alone. Keeping decision 95 and telling the
    person to press "Generate again" was not chosen. My reading, to be corrected if wrong: where no record of
    versions has been made yet, every version already counts as in use, so a review writes none. Owed: the S3
    and S9 designs.

## Where the approved definition and high-level design are out of date (2026-12-11)

Epic `ceb5eb0d010941f0`. Where a statement below differs from a story design, the story design and
the numbered decision are current.

Definition (the workflow can add a whole story to an approved definition, but has no amendment that
changes a constraint or an acceptance criterion; that feature is filed for after this epic):

| Statement | What is current |
|-----------|-----------------|
| k28, k29: approvals are remembered and stored by tool version | Per repository and language (47). Generated patterns stay stored by tool version. |
| ac19: an approval applies when the same tool version is seen again | It applies whatever the tool version, until a new pattern drops a file not yet approved (47). |
| k8, ac23: a file is claimed, ignored or approved as not source, or the review fails | A file whose drop a person approved also counts (48). |
| k1, ac53: a failed review keeps its own record in the repository | The audit step writes no record; the calling agent writes the review file (story s9). |
| ac36: settings are shown in either IDE client | VS Code and the terminal UI; JetBrains is parked (51). |
| s12 ac2, ac5: the flag states its status, time, languages and a digest of default groups | The flag is one version number (story s12). |
| s12 ac9: held patterns are approved in Review settings | Also from the one approval request in the VS Code chat or the terminal UI (52). |
| s12 ac11: regenerating in Review settings runs the bootstrap again | Regeneration settles the patterns and leaves the flag as it is (story s6). |
| No criterion for the build-time approval request, or for registration writing no build commands | Decisions 52 and 53 (stories s11, s12). |
| k27-k29 and the HLD sketches: language patterns are regular expressions | Gitignore-style lines, matched with the `ignore` package; `!` allowed in language patterns, refused in not-source patterns (57). |
| ac10 (security bootstrap): the person can cancel | No cancel control; a run ends by its 60-minute limit or a daemon stop (63, 64). |
| s12: bootstrap retried at every start and approval | Stops after three failures in a row for the language; an approve or undo naming that language, a new language version or a manual start restarts it (65). |

Plan (2026-12-12): the DEF wording is corrected after this epic with the parked definition-amendments
feature, which adds a superseded note per criterion. Until then this table and the numbered decisions
are the source for the sanity check.

Settled 2026-12-12: s12 ac10 says the person can cancel a running bootstrap; no cancel control is offered (63).

High-level design:

| Statement | What is current | Can an amendment say it? |
|-----------|-----------------|--------------------------|
| Durability: approvals are tied to a tool version | Per repository and language (47) | Yes, not yet proposed |
| Story s12 depends on no shared contract | It uses sc1, sc4, sc5, sc6 and sc7 | Yes; sc4 is pending (AMD-12), the others are not proposed |
| Framework summary: the ways a file is accounted for | Approved drops are a further way (48) | No |
| Story s6: both IDE clients; the only way to record an approval | VS Code and terminal UI (51); the approval request is a second way (52) | No |
| Story s9: the record is kept in the repository | The calling agent writes it | No |
| Story s11 names no dependency on story s12 | Its build gate calls s12's request and run | No |
| sc13: `run` takes the audit parts as a third argument | They are given to `create` (story s10) | Only an added line (AMD-7, pending) |
| AMD-20 (sc4 `inUseKeys`): the keys the last settlement of the whole repository saw | A settlement over a copy, such as a review, also adds the keys it saw, and never removes one (103). The change `set-in-use` is the same. | No: a proposal cannot be edited and a rejected id is dead, so AMD-20 is approved as it stands (decided 2026-12-23). S3 states the real behavior; S1, S3 and S6 cite AMD-20. |
