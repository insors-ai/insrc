/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Shared real-TOML Vibe config.toml access (LLD sc4) — parse for understanding
 * via smol-toml (an already-declared dependency), replacing every hand-written
 * line-based TOML reader this codebase has grown for Vibe's config file. Used
 * by BOTH the daemon (registration, cleanup) and the VS Code plugin (its own
 * config writer), so this module is bundled into both codebases' builds.
 *
 * s4/t2: the read-only half — declaresServer/entries. The write half
 * (upsertServer/removeServer) and the PID-liveness lock are later Tasks in
 * this Story.
 */
import { parse as parseToml } from 'smol-toml';
import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { publishCreateOnly } from '../workflow/team/create-only.js';

/** One `[[mcp_servers]]` entry's fields this codebase actually manages. */
export interface VibeConfigEntry {
  readonly name: string;
  readonly command?: string | undefined;
  readonly args?: readonly string[] | undefined;
}

/** The result of an upsertServer/removeServer edit (a later Task in this
 *  Story). 'unchanged' (upsert found the entry already matches), 'absent'
 *  (remove found no matching entry), 'written' (a verified, atomically
 *  committed real change), or 'refused' with a reason (the config cannot be
 *  changed safely). Exported now so the type is stable before its own logic
 *  lands. */
export type VibeConfigEditOutcome =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'absent' }
  | { readonly kind: 'written'; readonly bytePreserved: true }
  | { readonly kind: 'refused'; readonly reason: string };

/** The narrow filesystem seam VibeConfigAccess and acquireVibeConfigLock need,
 *  synchronous to match every existing Vibe-config reader/writer in this
 *  codebase (mcp-register.ts's readFileSync-based seams, the plugin's
 *  HostFileSystem). */
export interface VibeConfigFs {
  /** File content, or undefined when the file does not exist. */
  read(path: string): string | undefined;
  /** Writes `content` to `path` ONLY if it does not already exist (creating
   *  the parent directory first); 'created' on success, 'exists' when
   *  another writer got there first — never throws for that one reason. */
  createExclusive(path: string, content: string): 'created' | 'exists';
  /** Removes `path`; a safe no-op if it is already gone. */
  remove(path: string): void;
  /** Unconditionally writes `content` to `path`, creating the parent
   *  directory first. Used only for a temp file the surgical write engine
   *  then atomically renames into place -- never for the real path itself. */
  write(path: string, content: string): void;
  /** Atomically replaces `to` with `from`'s content (same filesystem). */
  rename(from: string, to: string): void;
  /** Whether `path` currently exists as a plain regular file (via lstat, not
   *  following symlinks) -- the destination-identity half of the surgical
   *  write engine's immediately-before-rename check, alongside the content
   *  re-read. `false` for a missing path, a directory, a symlink or anything
   *  else that is not a plain file. */
  isRegularFile(path: string): boolean;
  /** Whether ANYTHING exists at `path` (via lstat, not following symlinks) --
   *  a dangling symlink, a directory, or anything else still counts as
   *  "exists", unlike `read`, which reports `undefined` for a dangling
   *  symlink too (its target is unreadable) and so cannot by itself tell
   *  "truly absent" apart from "something is there, just not a readable
   *  file". Used only to confirm a path that did NOT exist before an edit
   *  is STILL genuinely absent immediately before the rename -- never to
   *  decide content equality, which `read` alone still owns. */
  exists(path: string): boolean;
}

/** The production VibeConfigFs over real node:fs — the one implementation
 *  every consumer in this codebase (daemon, plugin) can share, synchronous
 *  throughout like every existing Vibe-config reader/writer. createExclusive
 *  reuses the existing hard-link-based publishCreateOnly primitive (Story
 *  team/create-only.ts), already proven for this exact create-only need. */
export const nodeVibeConfigFs: VibeConfigFs = {
  read(path: string): string | undefined {
    try { return readFileSync(path, 'utf8'); }
    catch { return undefined; }
  },
  createExclusive(path: string, content: string): 'created' | 'exists' {
    return publishCreateOnly(path, content);
  },
  remove(path: string): void {
    try { unlinkSync(path); } catch { /* already gone */ }
  },
  write(path: string, content: string): void {
    // ONLY ever called for a brand-new temp file (never the real path
    // itself -- see this interface's own doc comment), so `mode` here
    // always governs this file's real creation, never a no-op against an
    // already-existing one. Private (0600) from the very first byte: a
    // config.toml can hold secrets (an MCP server's own auth fields, for
    // instance), so the full replacement content must never sit on disk
    // under a broader, umask-derived default mode even briefly between
    // this write and the later rename's own permission fix-up.
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { encoding: 'utf8', mode: 0o600 });
  },
  rename(from: string, to: string): void {
    // `from` was created private (0600) by `write` above; apply the
    // DESTINATION's real preserved mode (or keep the already-private 0600
    // default for a brand-new file) immediately before publication -- a
    // plain rename does not inherit the destination's own permissions, it
    // keeps the source's, so every surgical edit would otherwise silently
    // widen a deliberately-restrictive mode (e.g. 0600) to whatever `write`
    // used.
    try {
      chmodSync(from, lstatSync(to).mode & 0o777);
    } catch {
      // either the destination genuinely does not exist yet (brand-new
      // file: 0600 is already correct), or lstat failed for some other
      // reason -- either way, falling through with the already-private
      // 0600 `from` already has is the safe default, never a fallback to
      // something broader.
    }
    renameSync(from, to);
  },
  isRegularFile(path: string): boolean {
    try { return lstatSync(path).isFile(); } catch { return false; }
  },
  exists(path: string): boolean {
    try { lstatSync(path); return true; } catch { return false; }
  },
};

/** Read/write access to a Vibe config.toml's `[[mcp_servers]]` entries:
 *  real-TOML-parsed reads, byte-preserving surgical writes. */
export interface VibeConfigAccess {
  readonly declaresServer: (name: string) => boolean;
  readonly entries: readonly VibeConfigEntry[];
  readonly upsertServer: (entry: VibeConfigEntry) => VibeConfigEditOutcome;
  readonly removeServer: (name: string) => VibeConfigEditOutcome;
}

/** Extract the file's top-level `mcp_servers` array-of-tables as
 *  `VibeConfigEntry[]`. A real parse (smol-toml), so quoted table/key names,
 *  inline tables, multiline strings and comments are all handled correctly —
 *  never a line heuristic. Malformed TOML or a shape without `mcp_servers`
 *  reads as no entries, never a fabricated guess. */
function parseEntries(text: string): readonly VibeConfigEntry[] {
  let doc: unknown;
  try { doc = parseToml(text); } catch { return []; }
  if (typeof doc !== 'object' || doc === null) return [];
  const servers = (doc as Record<string, unknown>)['mcp_servers'];
  if (!Array.isArray(servers)) return [];
  const entries: VibeConfigEntry[] = [];
  for (const raw of servers) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r['name'] !== 'string') continue;
    const command = typeof r['command'] === 'string' ? r['command'] : undefined;
    const args = Array.isArray(r['args']) && r['args'].every((a) => typeof a === 'string') ? r['args'] as readonly string[] : undefined;
    entries.push({ name: r['name'], ...(command !== undefined ? { command } : {}), ...(args !== undefined ? { args } : {}) });
  }
  return entries;
}

/** The RAW (untyped) object a real smol-toml parse produced for the
 *  `[[mcp_servers]]` entry named `name`, or `undefined` if the text doesn't
 *  parse or no such entry exists. Unlike `parseEntries`, this does NOT
 *  project `command`/`args` through a typeof guard -- it hands back
 *  whatever shape smol-toml actually produced (an object for a dotted key
 *  or sub-table, a plain string/array for the representable form), so a
 *  caller can tell "field absent" apart from "field present but in a form
 *  this module cannot safely set or clear with a plain line" (see
 *  `rawFieldUnrepresentable`). */
function rawEntryByName(text: string, name: string): Record<string, unknown> | undefined {
  let doc: unknown;
  try { doc = parseToml(text); } catch { return undefined; }
  if (typeof doc !== 'object' || doc === null) return undefined;
  const servers = (doc as Record<string, unknown>)['mcp_servers'];
  if (!Array.isArray(servers)) return undefined;
  for (const raw of servers) {
    if (typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>)['name'] === name) {
      return raw as Record<string, unknown>;
    }
  }
  return undefined;
}

/** Whether `raw` (a real-parsed `[[mcp_servers]]` entry) already defines
 *  `key` in a form this module's writer cannot safely set or clear with a
 *  plain `key = value` line -- i.e. present, but not a plain string
 *  (`command`) or plain string array (`args`). Grounded directly on the
 *  REAL parse (review r5, replacing the round 2-4 `managedKeyAlreadyDottedOrSubtabled`
 *  text-scan, which read the hand-written key decoder's own possibly-wrong
 *  decoding of a dotted/sub-tabled key's segments): a dotted key
 *  (`command.path = "old"`) or sub-table (`[mcp_servers.command]`) both
 *  parse to a plain object for `command`, which is neither a string nor
 *  absent -- exactly the case this module must refuse rather than guess at. */
function rawFieldUnrepresentable(raw: Record<string, unknown>, key: 'command' | 'args'): boolean {
  if (!(key in raw)) return false;
  const value = raw[key];
  if (key === 'command') return typeof value !== 'string';
  return !(Array.isArray(value) && value.every((v) => typeof v === 'string'));
}

/** Whether `text` (a Vibe config.toml's content, already read) declares an
 *  `[[mcp_servers]]` entry named `name`, via the SAME real smol-toml parse
 *  `VibeConfigAccess` itself uses for the question -- never the line-regex
 *  heuristic prior callers (e.g. the daemon's own registration pre-check)
 *  used before this export existed, which recognizes only a literal,
 *  unquoted `[[mcp_servers]]` header and silently misses a quoted
 *  equivalent (`[["mcp_servers"]]`) a real parser accepts just as validly.
 *  `'unreadable'` (text is not valid TOML at all) is reported distinctly
 *  from `'absent'` (valid TOML, genuinely no such entry) so a caller can
 *  choose not to conflate "nothing is there" with "something is there but
 *  this parse could not read it". */
export function vibeConfigDeclaresServer(text: string, name: string): 'declared' | 'absent' | 'unreadable' {
  try { parseToml(text); } catch { return 'unreadable'; }
  return parseEntries(text).some((e) => e.name === name) ? 'declared' : 'absent';
}

/** A single TOML header key segment: bare, or a quoted basic/literal string. */
const KEY_SEGMENT = String.raw`(?:[A-Za-z0-9_-]+|"(?:[^"\\]|\\[^\n])*"|'[^']*')`;
const DOTTED_KEY = `${KEY_SEGMENT}(?:\\s*\\.\\s*${KEY_SEGMENT})*`;

/** A TOML table header line: `[a.b]`, `[[a.b]]`, or with any segment quoted
 *  (`["a"."b.c"]`, `[['x']]`) -- a quoted header must still be recognized as
 *  its OWN section, or its lines would be absorbed into whatever unrelated
 *  section happens to precede it, corrupting that section's own replace span.
 *
 *  The trailing comment is matched with `[^\n]*`, never `.*` (review r5
 *  finding 1, live-confirmed): JS regex `.` does not match the Unicode
 *  line-separator/paragraph-separator characters (U+2028/U+2029), which are
 *  legal content inside a TOML comment but NOT inside the `lines` array
 *  here (split only on '\n', so a literal U+2028 can still sit mid-line).
 *  With `.*`, a header followed by a comment containing one of these
 *  characters fails to match HEADER_RE at all, so parseSections never
 *  recognizes it as a section boundary and silently folds its header +
 *  body into whatever section precedes it -- corrupting that preceding
 *  section's own replace/removal span (e.g. deleting an unrelated table
 *  along with a removed `[[mcp_servers]]` entry, or reattaching a
 *  sub-table header to the wrong preceding entry). */
const HEADER_RE = new RegExp(`^\\s*(\\[\\[|\\[)\\s*(${DOTTED_KEY})\\s*(\\]\\]|\\])\\s*(?:#[^\\n]*)?$`);

/** Split a TOML dotted-key header's inner text (e.g. `a.b`, `"a"."b.c"`) into
 *  its OWN bare key segments, quoting removed from each. Kept as an array,
 *  never rejoined into a single string: a ONE-segment quoted name that
 *  merely CONTAINS a literal dot (`["mcp_servers.env"]`, one segment,
 *  `mcp_servers.env`) must stay distinguishable from a genuine TWO-segment
 *  dotted path (`[mcp_servers.env]`, segments `mcp_servers` + `env`) -- a
 *  string-join would make both normalize to the identical text
 *  "mcp_servers.env", wrongly treating the first (an unrelated top-level
 *  table) as a sub-table of mcp_servers. */
function splitDottedKey(raw: string): readonly string[] {
  const segmentRe = /[A-Za-z0-9_-]+|"(?:[^"\\]|\\.)*"|'[^']*'/g;
  return (raw.match(segmentRe) ?? []).map(decodeKeySegment);
}

/** One parsed section: its header line index and its span in the line array. */
interface TomlSection {
  /** The header's own dotted-key segments, e.g. `['mcp_servers']` or
   *  `['mcp_servers', 'env']` -- never a joined string (see splitDottedKey). */
  readonly segments: readonly string[];
  readonly isArray: boolean;
  /** Index of the header line. */
  readonly headerIndex: number;
  /** Index one past the section's last line (header + body); grows as body lines are added. */
  endIndex: number;
  readonly body: string[];
}

/** Whether the file defines the top-level `mcp_servers` key OUTSIDE any
 *  `[[mcp_servers]]` header -- as a plain inline array, even an EMPTY one
 *  (`mcp_servers = []`), OR via a dotted-key assignment whose first segment
 *  is `mcp_servers` (`mcp_servers."a#b".foo = "bar"`, segments
 *  `['mcp_servers','a#b','foo']`) -- review P1 finding: the original check
 *  only matched a BARE one-segment `mcp_servers` key, missing this dotted
 *  preamble-assignment form, which implicitly defines `mcp_servers` as a
 *  plain table exactly like the header form `[mcp_servers."a#b"]` does (live-
 *  confirmed: appending `[[mcp_servers]]` after either form produces TOML
 *  smol-toml itself rejects as a duplicate key). Such a key can only appear
 *  in the lines BEFORE the first table header in the whole file (TOML has
 *  no other concept of "unowned top-level" once any header has begun; every
 *  subsequent bare `key = value` line belongs to whichever table most
 *  recently opened). An empty inline array has ZERO real entries and so
 *  can slip past locateSection's own total-entry-count cross-check (0
 *  parsed entries, 0 [[mcp_servers]] header sections -- no mismatch) while
 *  still making it invalid TOML to then append a brand-new
 *  `[[mcp_servers]]` header, which would redefine the same key a second
 *  time in a different syntax. */
function preambleDefinesMcpServers(lines: readonly string[], sections: readonly TomlSection[]): boolean {
  const boundary = sections.length > 0 ? Math.min(...sections.map((s) => s.headerIndex)) : lines.length;
  let i = 0;
  while (i < boundary) {
    const key = lineKeySegments(lines[i]!);
    if (key === undefined) { i += 1; continue; }
    if (key.segments[0] === 'mcp_servers') return true;
    i = valueEndLineIndex(lines, i, key.valueStart) + 1;
  }
  return false;
}

/** Split the file into lines and parse the top-level sections with their
 *  spans. A header is only ever recognized on a line that is NOT already
 *  part of some preceding key's own multi-line value: a `[fake]`-looking
 *  line sitting inside a triple-quoted string (or a multi-line array) is
 *  real string/array CONTENT, not TOML syntax, and must never be mistaken
 *  for a fresh section header -- which would wrongly split that value's own
 *  span into two "sections" and corrupt whichever one gets edited. Every
 *  key line (inside or outside a tracked section) therefore has its entire
 *  value span, via valueEndLineIndex, consumed as one unit before the next
 *  line is even tested against HEADER_RE.
 *
 *  A comment or blank line is NOT committed into the current section's own
 *  body/endIndex as soon as it is seen -- it is buffered in `pending` until
 *  either a REAL key line for this same section follows (proving it truly
 *  belongs here, e.g. a comment between two of the section's own fields)
 *  or EOF is reached with nothing further (the section is still the last
 *  thing in the file, so a trailing comment has nowhere else to belong).
 *  If a NEW header is encountered first, `pending` is discarded without
 *  being committed, leaving those lines un-owned by either section --
 *  review r7 finding 1, live-confirmed: a comment conventionally documents
 *  the header that FOLLOWS it, not the one before, so the original
 *  eager-commit behavior (absorb every line up to the next header into the
 *  PRECEDING section) deleted a comment documenting the next server or
 *  table whenever the entry it immediately preceded was removed. Leaving
 *  such lines un-owned means neither section's own removable span ever
 *  includes them, so they survive untouched regardless of which section a
 *  caller later removes or replaces. */
function parseSections(lines: readonly string[]): TomlSection[] {
  const sections: TomlSection[] = [];
  let current: TomlSection | undefined;
  let pending: number[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const header = HEADER_RE.exec(line);
    if (header !== null) {
      pending = [];
      current = { segments: splitDottedKey(header[2]!), isArray: header[1] === '[[', headerIndex: i, endIndex: i + 1, body: [] };
      sections.push(current);
      i += 1;
      continue;
    }
    const key = lineKeySegments(line);
    if (key === undefined) {
      pending.push(i);
      i += 1;
      continue;
    }
    const end = valueEndLineIndex(lines, i, key.valueStart);
    if (current !== undefined) {
      for (const p of pending) { current.body.push(lines[p]!); current.endIndex = p + 1; }
      pending = [];
      for (let j = i; j <= end; j++) { current.body.push(lines[j]!); current.endIndex = j + 1; }
    }
    i = end + 1;
  }
  if (current !== undefined) {
    for (const p of pending) { current.body.push(lines[p]!); current.endIndex = p + 1; }
  }
  return sections;
}

/** Whether a section's own segments are exactly `['mcp_servers']` (never a
 *  one-segment name that merely contains the literal text "mcp_servers"
 *  plus more, or a quoted name that happens to render the same joined). */
function isMcpServersTable(s: TomlSection): boolean {
  return s.segments.length === 1 && s.segments[0] === 'mcp_servers';
}

/** Whether a section is a genuine sub-table of mcp_servers -- its FIRST
 *  segment is exactly `mcp_servers` and it has further segments, e.g.
 *  `[mcp_servers.env]` (segments `['mcp_servers','env']`). A one-segment
 *  quoted name that merely CONTAINS a literal dot (`["mcp_servers.env"]`,
 *  segments `['mcp_servers.env']`) is NOT this -- it is an unrelated
 *  top-level table and must never be absorbed into mcp_servers' own span. */
function isMcpServersSubTable(s: TomlSection): boolean {
  return s.segments.length > 1 && s.segments[0] === 'mcp_servers';
}

/** A section's own `name` value, via a REAL parse of just its body (wrapped
 *  in a throwaway table so smol-toml can parse it on its own) -- never a
 *  text search over its raw lines. A text search over raw lines cannot tell
 *  TOML syntax apart from arbitrary string CONTENT: an unrelated field's own
 *  multi-line string value could contain a line that merely reads like
 *  `name = "<target>"`, which a line-by-line regex would wrongly treat as
 *  this section's real name.
 *
 *  The joined text is given its OWN trailing `\n`, never left as a bare
 *  join (review r8, live-confirmed): `toLines` splits only on `'\n'`, so on
 *  a CRLF file each line retains its own trailing `\r` as ordinary line
 *  content, including the section's own LAST body line. Joining
 *  `s.body` with `'\n'` and nothing after it then leaves that line's own
 *  `\r` as the very last character of the reconstructed text -- a bare
 *  CR with no following LF, which smol-toml rejects ("each key-value
 *  declaration must be followed by an end-of-line"), making this function
 *  throw and report `undefined` for a perfectly valid CRLF entry. A
 *  trailing `'\n'` restores the real end-of-line the body line's own `\r`
 *  was always paired with in the original file, with no effect on an LF
 *  file (a blank trailing line is ordinary, valid TOML either way). */
function sectionName(s: TomlSection): string | undefined {
  try {
    const doc = parseToml(`${['[t]', ...s.body].join('\n')}\n`) as Record<string, unknown>;
    const t = doc['t'];
    if (typeof t !== 'object' || t === null) return undefined;
    const name = (t as Record<string, unknown>)['name'];
    return typeof name === 'string' ? name : undefined;
  } catch { return undefined; }
}

/** The `[[mcp_servers]]` sections whose body names `name`. */
function mcpServerSections(sections: readonly TomlSection[], name: string): TomlSection[] {
  return sections.filter((s) => s.isArray && isMcpServersTable(s) && sectionName(s) === name);
}

/** Split file text into real lines (dropping only the artifact of a final newline). */
function toLines(text: string): string[] {
  const lines = text.split('\n');
  return lines.at(-1) === '' ? lines.slice(0, -1) : lines;
}

/** Escape a string into a TOML basic string (double-quoted): backslash/quote
 *  plus every C0 control character (including bare newline/tab/CR, which are
 *  otherwise invalid unescaped inside a TOML basic string) and DEL. Without
 *  this, a command/arg value containing e.g. a newline would be written out
 *  as a literal line break, producing invalid TOML on the next parse rather
 *  than setting that value. */
const tomlString = (s: string): string => `"${s.replace(/[\\"\x00-\x1f\x7f]/g, (c) => {
  switch (c) {
    case '\\': return '\\\\';
    case '"': return '\\"';
    case '\b': return '\\b';
    case '\t': return '\\t';
    case '\n': return '\\n';
    case '\f': return '\\f';
    case '\r': return '\\r';
    default: return `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
  }
})}"`;

/** The canonical entry body lines for a `[[mcp_servers]]` section matching this
 *  entry's own fields (name always present; command/args only when set). Used
 *  only for a brand-new section (no existing body to merge into). */
function entryBodyLines(entry: VibeConfigEntry): string[] {
  const lines = [`name = ${tomlString(entry.name)}`];
  if (entry.command !== undefined) lines.push(`command = ${tomlString(entry.command)}`);
  if (entry.args !== undefined) lines.push(`args = [${entry.args.map(tomlString).join(', ')}]`);
  return lines;
}

/** Decode a basic (double-quoted) TOML string's own escapes EXACTLY as the
 *  real smol-toml dependency's own grammar does (verified against its own
 *  source, `node_modules/smol-toml/dist/primitive.js`): the named ones
 *  (`\b \t \n \f \r \e \" \\`) plus the hex-digit forms (`\xHH` 2 hex
 *  digits, `\uXXXX` 4 hex digits, `\UXXXXXXXX` 8 hex digits) -- `\e` and
 *  `\x` are TOML 1.1 spec (not merely smol-toml's own leniency; confirmed
 *  against <https://toml.io/en/v1.1.0#string>), this module's own prior
 *  comment calling them non-standard was itself wrong (review r7 finding
 *  2). smol-toml's own grammar accepts EXACTLY these 11 forms and nothing
 *  else -- any other escape is a parse error there, so this decoder is
 *  only ever invoked (via `splitDottedKey`/`lineKeySegments`, from
 *  `parseSections`/`mergeEntryBody`/etc.) on text some caller has already
 *  confirmed parses with the real parser; every escape it actually
 *  encounters in practice must therefore be one of these 11, making the
 *  `default` branch below effectively unreachable on real input.
 *
 *  That branch still matters precisely because "effectively unreachable"
 *  is not a proof: review r6 finding 1 found that the OLD default behavior
 *  (decode an unrecognized escape by appending the escaped character
 *  itself, dropping the backslash) decoded `\e` -- a form this decoder did
 *  not yet recognize at the time -- to `'e'`, which for the quoted key
 *  `"mcp_s\ervers"` coincidentally reconstructed the exact literal text
 *  "mcp_servers", the array's own MANAGED key name, out of an unrelated
 *  quoted key; `removeServer`'s ownership scan then treated an unrelated
 *  table as mcp_servers' own sub-table and deleted it. The fix is not
 *  simply "recognize `\e` too" (today's fix would just become tomorrow's
 *  bug for the NEXT unrecognized form) -- the `default` branch itself now
 *  keeps the escape's own un-decoded text (backslash included) rather
 *  than guessing a character, so ANY escape form this decoder does not
 *  yet recognize decodes to something that still contains a literal `\`
 *  and can never equal a managed key name (`mcp_servers`, `name`,
 *  `command`, `args`) or any other key this module compares a decoded
 *  segment against, none of which legitimately contain a backslash
 *  themselves. This does not claim a decoded backslash is impossible in
 *  general -- the recognized `\\` escape decodes to a real backslash too
 *  -- only that it can never appear in the SPECIFIC fixed set of ASCII
 *  identifiers this module matches decoded segments against. */
function decodeTomlBasicString(inner: string): string {
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (c !== '\\') { out += c; continue; }
    const next = inner[i + 1];
    switch (next) {
      case 'b': out += '\b'; i += 1; break;
      case 't': out += '\t'; i += 1; break;
      case 'n': out += '\n'; i += 1; break;
      case 'f': out += '\f'; i += 1; break;
      case 'r': out += '\r'; i += 1; break;
      case 'e': out += '\x1b'; i += 1; break;
      case '"': out += '"'; i += 1; break;
      case '\\': out += '\\'; i += 1; break;
      case 'x': out += String.fromCodePoint(Number.parseInt(inner.slice(i + 2, i + 4), 16)); i += 3; break;
      case 'u': out += String.fromCodePoint(Number.parseInt(inner.slice(i + 2, i + 6), 16)); i += 5; break;
      case 'U': out += String.fromCodePoint(Number.parseInt(inner.slice(i + 2, i + 10), 16)); i += 9; break;
      default: out += next !== undefined ? `\\${next}` : '\\'; i += 1; break;
    }
  }
  return out;
}

/** Decode a single quoted or bare TOML key segment's quoting away (shares
 *  the same basic/literal-string decoding as splitDottedKey, for the same
 *  reason: a key's own text must be compared on what it MEANS, not on its
 *  surface spelling). */
function decodeKeySegment(seg: string): string {
  if (seg.startsWith('"')) { try { return decodeTomlBasicString(seg.slice(1, -1)); } catch { return seg; } }
  if (seg.startsWith('\'')) return seg.slice(1, -1);
  return seg;
}

/** The key a line assigns to, as its OWN decoded dotted-key segments (e.g.
 *  `['metadata', 'description']` for `metadata.description = ...`, or
 *  `['command']` for an escaped `"command" = ...`) -- undefined only
 *  when the line is not a `key = value` line at all (a comment, a blank
 *  line, or a continuation line already consumed as part of a preceding
 *  multi-line value). A DOTTED key (more than one segment) can never equal
 *  one of the single-word managed field names, but it is still very much a
 *  REAL key line whose own value span must be consumed as one unit -- never
 *  undefined, or a multi-line value assigned through a dotted key (e.g.
 *  `metadata.description = """\n...\n"""`) would be left unrecognized as a
 *  key line, and one of its own continuation lines could then be
 *  misread as if it were a fresh line of its own. `valueStart` is the
 *  column right after this match's OWN `=` -- never found via a fresh
 *  `line.indexOf('=')`, which would instead find the FIRST `=` anywhere in
 *  the line, including one sitting inside the key's own quoting (a key
 *  quoted as `"a=b"` contains a literal `=` that is not the assignment
 *  operator at all), misplacing where the value scan even starts. */
function lineKeySegments(line: string): { readonly segments: readonly string[]; readonly valueStart: number } | undefined {
  const m = new RegExp(`^\\s*(${DOTTED_KEY})\\s*=`).exec(line);
  return m === null ? undefined : { segments: splitDottedKey(m[1]!), valueStart: m[0].length };
}

/** Scans a value starting at `lines[startIndex]` column `startCol` (just past
 *  the key's own `=`) and returns the index of the LAST line that value
 *  spans. A plain scalar (string, number, boolean) always ends on its own
 *  start line, but a TOML array can continue across many lines (e.g.
 *  `args = [\n  "a",\n  "b",\n]`), and a triple-quoted string can too --
 *  either must be recognized as ONE value so merging never leaves orphaned
 *  continuation lines of a value it only partly replaced (which is invalid
 *  TOML the moment it no longer balances). Tracks bracket/brace depth and
 *  string-quoting state across lines; a `#` comment (TOML comments are legal
 *  on their own line inside a multi-line array) is skipped to end-of-line
 *  wherever it is not inside a string. */
/** How many of `s`'s own leading characters repeat `s[0]` -- used to find a
 *  multi-line string's REAL closing delimiter when up to 2 literal quote
 *  characters sit as content right before it (see valueEndLineIndex). */
function quoteRunLength(s: string): number {
  let n = 0;
  while (s[n] === s[0]) n += 1;
  return n;
}

function valueEndLineIndex(lines: readonly string[], startIndex: number, startCol: number): number {
  let depth = 0;
  let quote: '"""' | '\'\'\'' | '"' | '\'' | undefined;
  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i]!;
    let col = i === startIndex ? startCol : 0;
    while (col < line.length) {
      const rest = line.slice(col);
      if (quote === '"""') {
        // TOML allows up to 2 literal quote characters as CONTENT
        // immediately before a multi-line basic string's closing
        // delimiter, so a run of 4 or 5 quotes in a row still closes with
        // its LAST three -- greedily treating the FIRST three of a longer
        // run as the close would end the string one or two characters
        // early, leaving the rest of this run (and whatever follows) to be
        // misread as if it were outside the string already.
        if (rest[0] === '"') { const run = quoteRunLength(rest); if (run >= 3) { quote = undefined; col += run; continue; } }
        col += rest.startsWith('\\') ? 2 : 1;
        continue;
      }
      if (quote === '\'\'\'') {
        if (rest[0] === '\'') { const run = quoteRunLength(rest); if (run >= 3) { quote = undefined; col += run; continue; } }
        col += 1;
        continue;
      }
      if (quote === '"') {
        if (rest.startsWith('\\')) { col += 2; continue; }
        if (rest.startsWith('"')) quote = undefined;
        col += 1;
        continue;
      }
      if (quote === '\'') {
        if (rest.startsWith('\'')) quote = undefined;
        col += 1;
        continue;
      }
      if (rest.startsWith('#')) { col = line.length; continue; }
      if (rest.startsWith('"""')) { quote = '"""'; col += 3; continue; }
      if (rest.startsWith('\'\'\'')) { quote = '\'\'\''; col += 3; continue; }
      if (rest.startsWith('"')) { quote = '"'; col += 1; continue; }
      if (rest.startsWith('\'')) { quote = '\''; col += 1; continue; }
      const ch = rest[0]!;
      if (ch === '[' || ch === '{') depth += 1;
      else if (ch === ']' || ch === '}') depth -= 1;
      col += 1;
    }
    if (depth <= 0 && quote === undefined) return i;
  }
  return lines.length - 1;
}

/** Whether `key`'s own value is the SAME in `existing` and `merged` -- used
 *  so mergeEntryBody only rewrites a field's line when its value actually
 *  changed, rather than unconditionally regenerating every managed field's
 *  line on every edit (which would silently drop a trailing inline comment
 *  on a field that never changed at all, just because some OTHER field on
 *  the same entry did). */
function fieldUnchanged(key: 'name' | 'command' | 'args', existing: VibeConfigEntry | undefined, merged: VibeConfigEntry): boolean {
  if (existing === undefined) return false;
  if (key === 'name') return existing.name === merged.name;
  if (key === 'command') return existing.command === merged.command;
  const a = existing.args;
  const b = merged.args;
  return a === undefined ? b === undefined : b !== undefined && a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Merge `merged`'s managed fields (name/command/args) into an EXISTING
 *  section's own body lines, touching only those fields' own lines: a field
 *  present in `merged` and ACTUALLY CHANGED from `existing` replaces its
 *  line in place (or is inserted, right after the last managed field found,
 *  when it was absent before); an unchanged field's original line(s) --
 *  including any trailing inline comment -- are kept verbatim rather than
 *  regenerated; a field absent from `merged` (cleared) drops its line
 *  entirely. Every other line -- unrelated settings, comments, blank
 *  lines, including one immediately preceding the next header -- passes
 *  through untouched, so the surgical write stays byte-preserving for
 *  everything this module does not itself manage. */
function mergeEntryBody(existingBody: readonly string[], existing: VibeConfigEntry | undefined, merged: VibeConfigEntry): string[] {
  const values: { readonly name: string; readonly command: string | undefined; readonly args: string | undefined } = {
    name: tomlString(merged.name),
    command: merged.command !== undefined ? tomlString(merged.command) : undefined,
    args: merged.args !== undefined ? `[${merged.args.map(tomlString).join(', ')}]` : undefined,
  };
  const managedKeys = ['name', 'command', 'args'] as const;
  const found = new Set<typeof managedKeys[number]>();
  const next: string[] = [];
  let lastManagedIndex = -1;
  let i = 0;
  while (i < existingBody.length) {
    const line = existingBody[i]!;
    const key = lineKeySegments(line);
    const managedKey = key !== undefined && key.segments.length === 1 ? managedKeys.find((mk) => mk === key.segments[0]) : undefined;
    if (managedKey === undefined) {
      if (key === undefined) { next.push(line); i += 1; continue; }
      // An UNRELATED key's own line -- still consume its full value span (not
      // just this one line) before moving on, so a multi-line value (e.g. a
      // triple-quoted string) is never left half-scanned: one of its own
      // continuation lines could otherwise read, in isolation, exactly like a
      // fresh `key = value` line -- including one that happens to spell a
      // managed key's own name inside what is really just string content --
      // and get wrongly rewritten or dropped as if it were real TOML.
      const end = valueEndLineIndex(existingBody, i, key.valueStart);
      for (let j = i; j <= end; j++) next.push(existingBody[j]!);
      i = end + 1;
      continue;
    }
    found.add(managedKey);
    // Consume the field's ENTIRE value span (a multi-line array or
    // triple-quoted string spans more than this one line) so a replace never
    // leaves orphaned continuation lines behind, and a clear never leaves
    // part of the old value's own lines in the file.
    const endIndex = valueEndLineIndex(existingBody, i, key!.valueStart);
    if (fieldUnchanged(managedKey, existing, merged)) {
      // Nothing about this field actually changed -- keep its original
      // line(s), trailing comment and all, rather than regenerating it.
      for (let j = i; j <= endIndex; j++) next.push(existingBody[j]!);
      lastManagedIndex = next.length - 1;
    } else {
      const value = values[managedKey];
      if (value !== undefined) { next.push(`${managedKey} = ${value}`); lastManagedIndex = next.length - 1; }
      // else: this field is cleared in `merged` -- drop every line of it.
    }
    i = endIndex + 1;
  }
  const missing = managedKeys.filter((k) => !found.has(k) && values[k] !== undefined);
  if (missing.length > 0) {
    const insertAt = lastManagedIndex === -1 ? 0 : lastManagedIndex + 1;
    next.splice(insertAt, 0, ...missing.map((k) => `${k} = ${values[k]}`));
  }
  return next;
}

/** Two entries are equal for 'unchanged' purposes when name/command/args all match. */
function entriesEqual(a: VibeConfigEntry, b: VibeConfigEntry): boolean {
  return a.name === b.name && a.command === b.command
    && (a.args === undefined ? b.args === undefined : b.args !== undefined && a.args.length === b.args.length && a.args.every((v, i) => v === b.args![i]));
}

/** Read/write VibeConfigAccess over the file at `path`. Reads are real-parsed
 *  via smol-toml on every access (the file is never held open, so a fresh
 *  read always reflects whatever is currently on disk) — a missing or
 *  malformed file reads as empty, never thrown, never fabricated. Writes are
 *  surgical text-level edits (unrelated servers/settings/comments survive
 *  byte-for-byte), guarded by acquireVibeConfigLock and a parse-for-
 *  understanding cross-check that refuses rather than guesses when the real
 *  parse and the text scan disagree on how many entries exist. */
export function createVibeConfigAccess(path: string, fs: VibeConfigFs): VibeConfigAccess {
  const readEntries = (): readonly VibeConfigEntry[] => {
    const text = fs.read(path);
    return text === undefined ? [] : parseEntries(text);
  };

  /** Locate the ONE `[[mcp_servers]]` section naming `name` in `originalText`,
   *  cross-checked against the real parse's own entry count for this name --
   *  refuses rather than guesses on any mismatch (more than one match, or the
   *  text scan and the real parse disagreeing). Returns the parsed lines,
   *  sections and the match (undefined when genuinely absent), or a refusal.
   *
   *  Also cross-checks the TOTAL entry count against the total number of
   *  `[[mcp_servers]]` HEADER sections found: TOML allows `mcp_servers` to be
   *  written as a plain inline array (`mcp_servers = [{ name = "x" }]`)
   *  instead of `[[mcp_servers]]` headers, which this module's surgical
   *  writer does not understand how to edit in place. Without this check, an
   *  entry absent BY NAME in such a file would look "genuinely absent" (0
   *  textual matches, 0 parsed entries for that name) and the caller would
   *  append a brand-new `[[mcp_servers]]` header -- defining the SAME
   *  top-level key a second time, in a different syntax, which is invalid
   *  TOML (a duplicate key). Refusing here, rather than guessing a
   *  representation this module cannot safely extend, is this module's own
   *  existing principle applied to a structural form it does not support. */
  function locateSection(originalText: string, name: string):
    | { readonly lines: string[]; readonly sections: readonly TomlSection[]; readonly match: TomlSection | undefined }
    | { readonly refused: true; readonly reason: string } {
    // `parseEntries` turns a genuine parse failure into the SAME empty list
    // it returns for "valid TOML, no mcp_servers key at all" -- without this
    // separate check, an upsert against unparseable existing text would see
    // 0 entries / 0 header sections (no mismatch) and append a brand-new
    // `[[mcp_servers]]` header onto text that was already broken, reporting
    // `written` for a file that is STILL not valid TOML afterward.
    if (originalText !== '') {
      try { parseToml(originalText); }
      catch { return { refused: true, reason: 'the existing config is not valid TOML; refusing rather than editing unparseable content' }; }
    }
    const allEntries = parseEntries(originalText);
    const semanticCount = allEntries.filter((e) => e.name === name).length;
    const lines = toLines(originalText);
    const sections = parseSections(lines);
    const matches = mcpServerSections(sections, name);
    const headerSections = sections.filter(isMcpServersTable);
    if (matches.length > 1 || matches.length !== semanticCount) {
      return { refused: true, reason: `cannot verify the '${name}' entry's own text location unambiguously (found ${matches.length} textual section(s), ${semanticCount} parsed entr${semanticCount === 1 ? 'y' : 'ies'}); refusing rather than guessing` };
    }
    if (allEntries.length !== headerSections.length || preambleDefinesMcpServers(lines, sections)) {
      return { refused: true, reason: `mcp_servers appears to be written at least partly as a plain inline array (found ${allEntries.length} real entr${allEntries.length === 1 ? 'y' : 'ies'} but only ${headerSections.length} [[mcp_servers]] section(s)), a representation this module cannot safely extend; refusing rather than guessing` };
    }
    // ISSUE-0b3114f87754959b repro case 1: a dotted sub-table header
    // (`[mcp_servers."a#b"]`) with NO `[[mcp_servers]]` array-of-tables header
    // anywhere already implicitly defines the top-level `mcp_servers` key as a
    // plain (non-array) table -- appending a brand-new `[[mcp_servers]]` header
    // below would redefine that same key as an array, which is invalid TOML
    // (live-confirmed: smol-toml rejects it with "trying to redefine an
    // already defined table or value"). When a real header already exists,
    // this is NOT a conflict: a dotted sub-table immediately after a
    // `[[mcp_servers]]` header is TOML's own standard way to attach a
    // sub-table to the LAST array element (see the `env`-sub-table fixtures
    // elsewhere in this module's own tests), so only refuse when there is no
    // array-of-tables header for it to attach to.
    if (headerSections.length === 0 && sections.some(isMcpServersSubTable)) {
      return { refused: true, reason: 'mcp_servers is already defined as a plain table via a dotted sub-table header (e.g. [mcp_servers."name"]), with no [[mcp_servers]] array-of-tables header to attach to; appending one would redefine the same key as an array, which is invalid TOML -- refusing rather than corrupting the file' };
    }
    return { lines, sections, match: matches[0] };
  }

  /** Writes `nextLines` in place of the file's current content. Immediately
   *  before the atomic rename, lstats AND re-reads the real path: if it
   *  previously existed, it must still be a plain regular file (not become a
   *  directory, symlink or anything else), and its content must still match
   *  `originalText` (a byte-identical external replacement under a different
   *  inode is accepted, per this check's own content-only guarantee -- mode/
   *  identity across such a replacement is out of scope). Any mismatch
   *  refuses rather than overwriting an unseen edit. The residual window
   *  between this check and the rename syscall itself is accepted and
   *  bounded, not eliminated (closing it fully needs a locking dependency
   *  this Story does not have; see acquireVibeConfigLock's own takeover
   *  guard for the same tradeoff elsewhere in this module). */
  function commit(originalText: string, existedBefore: boolean, nextLines: readonly string[]): VibeConfigEditOutcome {
    // Preserve whether the ORIGINAL file ended with a trailing newline rather
    // than always adding one -- unconditionally appending '\n' would alter
    // unrelated trailing formatting (and force an otherwise no-op edit to
    // write) for a file that never had one.
    const hadTrailingNewline = originalText === '' || originalText.endsWith('\n');
    const nextText = hadTrailingNewline ? `${nextLines.join('\n')}\n` : nextLines.join('\n');
    if (nextText === originalText) return { kind: 'unchanged' };
    // Final backstop, independent of every text-scan heuristic above (review
    // P1 round 4, live-confirmed): a REAL parse of the candidate text, right
    // before it would ever touch the filesystem. The text-scan checks
    // earlier in this module approximate TOML's own grammar well enough for
    // every case this module's tests name, but round 4's review found three
    // more a line-based/regex scan can never fully close (a key written with
    // TOML's two-digit `\x` escape -- not a real TOML escape form at all,
    // but one the hand-written key decoder didn't reject either -- and a
    // literal Unicode line-separator character inside a header's trailing
    // comment that `.` in the header regex doesn't match). Rather than
    // chase an unbounded list of further grammar corners by hand, this
    // module's own safety guarantee -- never write invalid TOML -- is
    // enforced directly: if the generated text does not itself re-parse,
    // refuse before writing anything, regardless of which upstream check
    // (if any) already approved the edit.
    try { parseToml(nextText); }
    catch (err) {
      return { kind: 'refused', reason: `the generated TOML would not itself parse (${(err as Error).message}); refusing rather than writing invalid content` };
    }
    const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
    try {
      fs.write(tmp, nextText);
      // When the file existed before, it must still be a plain regular file
      // with exactly the content last seen. When it did NOT exist before, the
      // real check is that the path is STILL genuinely absent -- `exists`,
      // not `read`: a dangling symlink (or any other non-file dirent) reads
      // as `undefined` too (its target, if any, is what `read` would fail to
      // open), so checking `read(path) === undefined` alone would wrongly
      // treat "something non-file is now there" as "still nothing is there"
      // and rename straight over it.
      const stillMatches = existedBefore
        ? fs.isRegularFile(path) && fs.read(path) === originalText
        : !fs.exists(path);
      if (!stillMatches) {
        fs.remove(tmp);
        return { kind: 'refused', reason: 'the config changed concurrently; refusing rather than overwriting an unseen edit' };
      }
      fs.rename(tmp, path);
      return { kind: 'written', bytePreserved: true };
    } catch (err) {
      // Never strand a private-but-still-live staging file on a write/rename
      // failure (e.g. ENOSPC) -- clean it up before propagating.
      fs.remove(tmp);
      throw err;
    }
  }

  function withLock(run: () => VibeConfigEditOutcome): VibeConfigEditOutcome {
    const lock = acquireVibeConfigLock(`${path}.lock`, fs);
    if ('refused' in lock) return { kind: 'refused', reason: lock.reason };
    try { return run(); } finally { lock.release(); }
  }

  return {
    declaresServer: (name: string): boolean => readEntries().some((e) => e.name === name),
    get entries(): readonly VibeConfigEntry[] { return readEntries(); },

    upsertServer(incoming: VibeConfigEntry): VibeConfigEditOutcome {
      return withLock(() => {
        const originalRaw = fs.read(path);
        const existedBefore = originalRaw !== undefined;
        const originalText = originalRaw ?? '';
        // Checked FIRST, against a REAL parse, independent of locateSection's
        // own text-location machinery (review r5, replacing the round 2-4
        // `managedKeyAlreadyDottedOrSubtabled` text-scan): a field the real
        // parse can only read as present-but-non-string/array (a dotted
        // `command.path = "old"` parses to `command: {path:"old"}`, which
        // parseEntries' own typeof guard hides as `undefined`) makes an
        // EXPLICIT set OR clear of that exact field look like a no-op to
        // entriesEqual below -- reporting 'unchanged' (a clear that silently
        // did nothing) or 'written' (a set that silently left the stale
        // value in place too) instead of refusing a request this module
        // cannot actually carry out. Running this ahead of locateSection
        // also fixes round 5 finding 3: a genuine no-op request (the merged
        // entry already matches) must still short-circuit via entriesEqual
        // even against a representation (e.g. a plain inline array) that
        // locateSection would otherwise refuse to text-edit -- no edit is
        // needed at all, so that refusal must never even be reached.
        const rawExisting = rawEntryByName(originalText, incoming.name);
        if (rawExisting !== undefined) {
          if ('command' in incoming && rawFieldUnrepresentable(rawExisting, 'command')) {
            return { kind: 'refused', reason: `the '${incoming.name}' entry already defines 'command' in a form (not a plain string) this module cannot safely set or clear with a plain line; refusing rather than guessing` };
          }
          if ('args' in incoming && rawFieldUnrepresentable(rawExisting, 'args')) {
            return { kind: 'refused', reason: `the '${incoming.name}' entry already defines 'args' in a form (not a plain string array) this module cannot safely set or clear with a plain line; refusing rather than guessing` };
          }
        }
        const sameNameEntries = parseEntries(originalText).filter((e) => e.name === incoming.name);
        const existing = sameNameEntries[0];
        // The three-case field-merge rule: a key OMITTED from `incoming` retains
        // the existing value; a key PRESENT with a defined value SETS it; a key
        // present but explicitly undefined CLEARS it. Any property on `incoming`
        // outside name/command/args is read by nothing here.
        const command = 'command' in incoming ? incoming.command : existing?.command;
        const args = 'args' in incoming ? incoming.args : existing?.args;
        const merged: VibeConfigEntry = { name: incoming.name, ...(command !== undefined ? { command } : {}), ...(args !== undefined ? { args } : {}) };
        // Only take the no-op shortcut when `name` resolves to EXACTLY ONE
        // real entry (review r6 finding 2, live-confirmed): comparing against
        // just the FIRST matching entry let a genuine duplicate registration
        // (two `[[mcp_servers]]` entries sharing the same `name`, one of
        // which happens to match the incoming request) silently report
        // 'unchanged' without ever reaching `locateSection`'s own, already-
        // correct ambiguity refusal (`matches.length > 1`) -- masking an
        // ambiguous config as if it were a safe no-op. A duplicate falls
        // through to `locateSection` below instead, which refuses it exactly
        // as it already does for every other duplicate-name request.
        if (sameNameEntries.length === 1 && existing !== undefined && entriesEqual(existing, merged)) return { kind: 'unchanged' };
        const located = locateSection(originalText, incoming.name);
        if ('refused' in located) return { kind: 'refused', reason: located.reason };
        const nextLines = located.match !== undefined
          ? [...located.lines.slice(0, located.match.headerIndex + 1), ...mergeEntryBody(located.match.body, existing, merged), ...located.lines.slice(located.match.endIndex)]
          : (() => {
              const body = entryBodyLines(merged);
              const last = located.lines.at(-1);
              const needsBlank = located.lines.length > 0 && last !== '' && last !== undefined;
              return [...located.lines, ...(needsBlank ? [''] : []), '[[mcp_servers]]', ...body];
            })();
        return commit(originalText, existedBefore, nextLines);
      });
    },

    removeServer(name: string): VibeConfigEditOutcome {
      return withLock(() => {
        const originalRaw = fs.read(path);
        const existedBefore = originalRaw !== undefined;
        const originalText = originalRaw ?? '';
        if (!parseEntries(originalText).some((e) => e.name === name)) return { kind: 'absent' };
        const located = locateSection(originalText, name);
        if ('refused' in located) return { kind: 'refused', reason: located.reason };
        if (located.match === undefined) return { kind: 'absent' };
        const s = located.match;
        // Collect every span this entry's own removal must drop: its own
        // header+body, plus every `[mcp_servers.<sub>]` table that TOML's
        // own array-of-tables scoping attaches to THIS element -- every
        // sub-table section up to the NEXT `[[mcp_servers]]` header (or
        // EOF), not merely the ones immediately consecutive with it. TOML
        // attaches a sub-table to whichever `[[mcp_servers]]` element was
        // last opened, regardless of unrelated tables in between; stopping
        // at the first unrelated header (as this used to) left such a
        // sub-table in the file, where it would then silently re-attach to
        // whatever entry now precedes the gap -- transferring settings
        // across servers rather than removing them. An unrelated header in
        // between is skipped over, never absorbed into a removed span, so
        // it survives untouched in place.
        const removeSpans: Array<[number, number]> = [[s.headerIndex, s.endIndex]];
        for (const x of located.sections) {
          if (x.headerIndex < s.endIndex) continue;
          if (isMcpServersTable(x)) break; // a new entry begins; this entry's ownership ends here
          if (isMcpServersSubTable(x)) removeSpans.push([x.headerIndex, x.endIndex]);
        }
        let nextLines: string[] = [];
        let cursor = 0;
        for (const [start, spanEnd] of removeSpans) {
          nextLines.push(...located.lines.slice(cursor, start));
          cursor = spanEnd;
        }
        nextLines.push(...located.lines.slice(cursor));
        const at = s.headerIndex;
        if (nextLines[at] === '' && nextLines[at - 1] === '') nextLines = [...nextLines.slice(0, at), ...nextLines.slice(at + 1)];
        return commit(originalText, existedBefore, nextLines);
      });
    },
  };
}

/** A held lock; release() is idempotent and safe to call more than once. */
export interface VibeConfigLockHandle {
  release(): void;
}

interface VibeConfigLockContent {
  readonly pid: number;
  readonly token: string;
  readonly acquiredAt: number;
}

function parseLockContent(raw: string | undefined): VibeConfigLockContent | undefined {
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<VibeConfigLockContent>;
    if (typeof value.pid !== 'number' || typeof value.token !== 'string' || typeof value.acquiredAt !== 'number') return undefined;
    return { pid: value.pid, token: value.token, acquiredAt: value.acquiredAt };
  } catch { return undefined; }
}

/** Whether `pid` is still running. `process.kill(pid, 0)` signals nothing and
 *  only observes existence; ESRCH means confirmed dead, any other outcome
 *  (including a permission error) is conservatively treated as alive, the
 *  same ESRCH-liveness convention this codebase already uses (approval-
 *  owner.ts, installation-mutation-gate.ts). */
function isProcessAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (err) { return (err as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

/** Acquire the PID-liveness lock at `path`: a `{pid, token, acquiredAt}` lock
 *  file written exclusively (parent directory created first, by
 *  VibeConfigFs.createExclusive). On contention, reclaim is attempted ONLY
 *  when the recorded holder's pid is confirmed dead (ESRCH) — age plays no
 *  part in that decision, so a merely paused-but-alive holder is never
 *  reclaimed regardless of how old its lock looks.
 *
 *  A plain unlink-then-recreate cannot by itself rule out two reclaimers
 *  both succeeding (one's unconditional unlink could delete the OTHER's
 *  just-created live lock, re-reading first narrows but never closes that
 *  window without an atomic compare-and-delete this codebase does not have).
 *  Instead, every reclaim attempt first takes an exclusive `.takeover` guard
 *  file at `path` — since ITS OWN exclusive create is atomic, only one
 *  reclaimer can ever hold it, so only one reclaimer ever performs the
 *  unlink+recreate below; every other reclaimer fails the guard and refuses
 *  immediately, never touching the main lock at all. The same pattern this
 *  codebase already uses for build-ledger ownership (workflow/approval-
 *  owner.ts's own takeover guard). release() re-reads the lock file and
 *  verifies it still carries this handle's own content before unlinking, so
 *  a holder whose lock has since been reclaimed by a successor never deletes
 *  that successor's lock.
 *
 *  The guard itself is acquired via a RECURSIVE call to this very function,
 *  not a hand-rolled parallel re-check-then-recreate sequence: a guard left
 *  behind by a reclaimer that crashed before releasing it is exactly the
 *  same kind of dead-holder resource the main lock itself can get stuck
 *  with, so it gets exactly the same already-correct, already-tested
 *  PID-liveness reclaim (including, if needed, the guard's OWN nested
 *  takeover guard) rather than a second, independently-written version of
 *  the identical race this function exists to close. This also gives the
 *  guard's cleanup the main lock's own content-matching `release()` (never
 *  an unconditional remove that could delete a DIFFERENT reclaimer's own,
 *  still-live guard). */
export function acquireVibeConfigLock(path: string, fs: VibeConfigFs): VibeConfigLockHandle | { readonly refused: true; readonly reason: string } {
  const content = JSON.stringify({ pid: process.pid, token: randomUUID(), acquiredAt: Date.now() });
  const release = (): void => {
    if (fs.read(path) === content) fs.remove(path);
  };
  if (fs.createExclusive(path, content) === 'created') return { release };
  const existingRaw = fs.read(path);
  const existing = parseLockContent(existingRaw);
  if (existing === undefined) return { refused: true, reason: 'the lock file exists but is unreadable or malformed' };
  if (isProcessAlive(existing.pid)) return { refused: true, reason: `the lock is held by pid ${existing.pid}` };
  const guardPath = `${path}.takeover`;
  const guard = acquireVibeConfigLock(guardPath, fs);
  if ('refused' in guard) return { refused: true, reason: 'lost the reclaim race to another writer' };
  try {
    // Re-check under the guard's own exclusion: no OTHER reclaimer could have
    // touched the main lock while holding the guard, so a changed content
    // here means the ORIGINAL (still-live, or already-reclaimed-before-this-
    // guard-existed) holder acted -- never touch it.
    if (fs.read(path) !== existingRaw) return { refused: true, reason: 'the lock contents changed during the reclaim check' };
    fs.remove(path);
    if (fs.createExclusive(path, content) === 'created') return { release };
    return { refused: true, reason: 'lost the reclaim race to another writer' };
  } finally {
    guard.release();
  }
}
