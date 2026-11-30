<!-- insrc:artifact ISSUE-0b3114f87754959b -->

# Read Vibe configs with a real TOML parser

## Reproduction

Register the insrc server in a Vibe config (`.vibe/config.toml`) holding one of these valid TOML forms.

1. `[mcp_servers."a#b"]` with no `[[mcp_servers]]` entry. Observed: not refused, so `[[mcp_servers]]` is appended and the file becomes invalid. Expected: a valid file, or a refusal with the file untouched.
2. An inline entry such as `mcp_servers = [{ name = "insrc'docs", command = "docs" }]`, written through the daemon. Observed: the daemon treats insrc as already registered and does not add it. Expected: insrc is added.
3. Section-like text inside an unrelated multi-line string, such as a `notes` value containing `[[mcp_servers]]` and `name = "insrc"`. Observed: the plugin writer treats that text as a real section and can corrupt the file, and the daemon treats insrc as registered. Expected: the text is left alone and insrc is registered.

These cases were reported by the code review and the build check of ISSUE-b902426092868097 and accepted there as known limits; they come from reading the code and were not run against a live Vibe.

## Root cause

Neither writer parses TOML. `createTomlMcpConfigWriter` in `vscode-plugin/src/hosts/toml-mcp-writer.ts` reads the file line by line and treats header-shaped lines as sections. `vibeConfigHasServer` in `src/daemon/mcp-register.ts` splits on `[[` and matches the name with a regular expression that accepts either quote as the closing delimiter. `src/shared/toml-inline-list.ts` scans strings and brackets by hand and checks table headers with a regular expression that excludes `#` and `]`, even inside quotes.

Each of these approximates TOML's grammar, so each can disagree with what the file really means. The three code review rounds on ISSUE-b902426092868097 kept finding rarer spellings for that reason.

## Fix intent

The Vibe config writers in the plugin and the daemon decide what a config holds from a real TOML parse, so spelling, quoting and text inside strings can no longer change the answer. Registering insrc leaves a valid file, keeps every other server and setting, and adds insrc exactly once. A config that cannot be changed safely is left untouched and the failure is reported.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/hosts/toml-mcp-writer.ts`
- **[[c2]]** `code` `src/daemon/mcp-register.ts`
- **[[c3]]** `code` `src/shared/toml-inline-list.ts`
- **[[c4]]** `analyze-bundle` `insrc_analyze_step: vscode-plugin/src/hosts/toml-mcp-writer.ts, callers and tests of the Vibe TOML config writers`
- **[[c5]]** `prior-artifact` `docs/standalone/keep-vibe-configs-valid-when-registering-E20261109b9024260/S001/CR.md`

## Reconciliation (Epic `unify-vibe-one-plain-cli-adapter`, Story s6)

### CLOSED

Epic Story s4 (`docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S004/TESTS.md`,
22 pass, 0 fail) replaced both writers' heuristic line-based parsing with a real TOML parse
(`createVibeConfigAccess`, `src/shared/vibe-config-access.ts`), which this issue's fix intent
asked for. Each of the three original reproduction cases is covered:

**Scope note on "the daemon" (code review P2, 2026-11-30):** for GLOBAL registration, the
daemon (`src/daemon/mcp-register.ts`) uses the shared parser (`createVibeConfigAccess` /
`vibeConfigDeclaresServer`) only as a PRECHECK to decide whether to skip or proceed; the
actual write, when it proceeds, delegates to the external `vibe mcp add` CLI command, not to
this module -- so nothing below proves that external command's own TOML handling for these
inputs, only that the shared parser's precheck reads them correctly (avoiding both a wrongly
skipped registration and a wrongly duplicated one). The VS Code plugin's OWN project-scoped
writer (`vscode-plugin/src/hosts/toml-mcp-writer.ts`) calls `upsertServer`/`removeServer`
directly, so for THAT path the citations below are full read-AND-write evidence, not just a
precheck.

1. **A dotted sub-table header with no `[[mcp_servers]]` array-of-tables entry** (the
   original repro's exact `[mcp_servers."a#b"]` form, PLUS the equivalent dotted-key
   preamble assignment `mcp_servers."a#b".foo = "bar"` with no header at all -- code review
   P1 found the first fix only checked table headers, missing this assignment form): live-
   verified this was NOT actually resolved by s4 alone -- `createVibeConfigAccess(...).
   upsertServer({name:'insrc', ...})` against either form appended a new `[[mcp_servers]]`
   header unconditionally, producing a file smol-toml itself rejects ("trying to redefine an
   already defined table or value") -- s4's own tracked `ac1` test exercises a DIFFERENT
   quoted-header shape (`[["mcp_servers"]]`, the array-of-tables form itself quoted) and
   never caught either. Fixed directly as part of this Task (t6): `locateSection` AND
   `preambleDefinesMcpServers` in `src/shared/vibe-config-access.ts` now refuse (file left
   untouched, still valid) when `mcp_servers` is already defined via either dotted form and
   no real `[[mcp_servers]]` header exists to attach to -- mirroring this module's own
   existing inline-array refusal. Live-verified after the fix: both repro forms now refuse
   cleanly and the original file is untouched. New tests in
   `src/shared/__tests__/vibe-config-access.test.ts`: `"upsertServer refuses rather than
   appending a conflicting [[mcp_servers]] header when mcp_servers is already defined as a
   dotted sub-table HEADER with no array-of-tables header to attach to (ISSUE-0b3114f87754959b
   repro case 1)"`, `"upsertServer ALSO refuses when mcp_servers is defined via a dotted-key
   PREAMBLE ASSIGNMENT ..."`, plus a sibling test confirming the LEGITIMATE coexistence case
   (a dotted sub-table immediately after a real `[[mcp_servers]]` entry, TOML's own standard
   sub-table-of-the-last-element form) still writes normally.
2. **An inline entry whose name merely starts with "insrc" (the original repro's literal
   example, `name = "insrc'docs"`) is correctly recognized as a DIFFERENT server, not a
   false-positive match for "insrc"**: live-verified directly against the real parser's READ
   path (`createVibeConfigAccess('/x/config.toml', ...).declaresServer('insrc')` on
   `mcp_servers = [{ name = "insrc'docs", command = "docs" }]` resolves `false`, and
   `entries` recovers the exact literal name `insrc'docs`, embedded apostrophe included --
   2026-11-30) -- this proves the daemon's registration PRECHECK correctly treats
   `insrc'docs` as a different server (so it does not wrongly skip adding plain `insrc`).
   **Correction (code review P2, round 2):** calling `upsertServer` against this EXACT file
   does NOT add a new entry -- the file holds `mcp_servers` as a plain inline array, a
   representation this module already refuses to extend (the SAME inline-array refusal case
   1's own fix tests), so the VS Code plugin's write path safely REFUSES here (file
   byte-unchanged, no corruption, no false success) rather than literally fulfilling the
   issue's original "insrc is added" expectation for this specific file shape. This refusal
   is itself the module's correct, by-design behavior (inline-array `mcp_servers` is never
   rewritten in place by this module, regardless of which name is involved) -- live-verified
   directly: `upsertServer({name:'insrc',...})` against this exact file resolves
   `{kind:'refused', ...}`, file unchanged. It does NOT by itself prove the daemon's external
   `vibe mcp add` call succeeds for this input -- that is the real `vibe` CLI's own TOML
   handling, outside this module, and unverified here. s4's own
   tracked `ac1` test covers TOML inline tables generally; this repro case's own exact example
   had no dedicated test, so one was added directly to this Story's test file:
   `src/shared/__tests__/vibe-config-access.test.ts`'s `"an inline mcp_servers entry whose
   name is a DIFFERENT string that merely starts with 'insrc' ... is never mistaken for the
   plain insrc server"`.
3. **Section-like text inside an unrelated multi-line string left alone, not treated as a
   real section or registration**: s4's own tracked `ac1` test exercises an ordinary
   (non-fake-syntax) multiline string value, not this repro case's specific "fake section/
   registration text" scenario. The REMOVAL/cleanup direction is covered by
   `src/daemon/__tests__/mcp-register.test.ts`'s `"removeVibeProjectServer ignores a
   'name = "insrc"' line inside a multiline string value"` and `"...ignores a fake
   [[table]] line inside a multiline string when finding chunk boundaries"`. Code review P2
   found those two citations alone do not establish the REGISTRATION direction this repro
   case actually describes ("insrc is added"), so a dedicated test was added for it:
   `src/shared/__tests__/vibe-config-access.test.ts`'s `"upsertServer ADDS a genuine insrc
   registration (not just removes/reads one) when the ONLY apparent 'insrc' text in the file
   is fake, embedded inside an unrelated entry's own multi-line string value ..."`, which
   proves `upsertServer` (the VS Code plugin's own write path) correctly adds a real entry
   and leaves the fake embedded text untouched. As with (2), this does not itself prove the
   daemon's external `vibe mcp add` call for this input; the daemon's own precheck correctly
   not treating the fake text as a registration is proven by the same read-path evidence
   case (2) cites.

Closed on this evidence (Story s6, t6).
