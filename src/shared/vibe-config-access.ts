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

/** The narrow filesystem seam VibeConfigAccess (and its own lock primitive)
 *  need, synchronous to match every existing Vibe-config reader/writer in
 *  this codebase (mcp-register.ts's readFileSync-based seams, the plugin's
 *  HostFileSystem). Widened by later Tasks as the write/lock paths need it. */
export interface VibeConfigFs {
  /** File content, or undefined when the file does not exist. */
  read(path: string): string | undefined;
}

/** Read-only access to a parsed Vibe config.toml's `[[mcp_servers]]` entries. */
export interface VibeConfigReader {
  readonly declaresServer: (name: string) => boolean;
  readonly entries: readonly VibeConfigEntry[];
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

/** Read-only VibeConfigAccess over the file at `path`: declaresServer/entries,
 *  real-parsed via smol-toml on every access (the file is never held open, so
 *  a fresh read always reflects whatever is currently on disk). A missing or
 *  malformed file reads as empty — never thrown, never fabricated. */
export function createVibeConfigAccess(path: string, fs: VibeConfigFs): VibeConfigReader {
  const readEntries = (): readonly VibeConfigEntry[] => {
    const text = fs.read(path);
    return text === undefined ? [] : parseEntries(text);
  };
  return {
    declaresServer: (name: string): boolean => readEntries().some((e) => e.name === name),
    get entries(): readonly VibeConfigEntry[] { return readEntries(); },
  };
}
