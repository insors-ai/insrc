/**
 * The reversible TOML mcp-config writer for hosts whose MCP registry is a TOML
 * array-of-tables — vibe's `~/.vibe/config.toml` (`[[mcp_servers]]`), the format
 * `vibe mcp add insrc --transport stdio --command node --arg <js>` writes.
 *
 * Same sc5 contract as the JSON McpConfigWriter (writeInsrcServer /
 * removeInsrcServer over HostFileSystem), same never-clobber discipline, now a
 * thin wrapper over the shared real-TOML VibeConfigAccess (sc4) — byte-preserving
 * surgical writes, PID-liveness locking, and the "refuse rather than guess"
 * discipline for anything it cannot safely edit in place (e.g. mcp_servers
 * written as a plain inline array) all come from that one module.
 */
import { createVibeConfigAccess, nodeVibeConfigFs, type VibeConfigFs } from '../../../src/shared/vibe-config-access.js';
import { HostFileAccessError, type HostFileSystem } from './fs.js';
import { SERVER_KEY, type McpConfigWriter } from './mcp-writer.js';

/** Build the reversible TOML mcp-config writer. `fs` is this writer's own
 *  existing sc5 contract surface (unused by the rewired implementation, kept
 *  for signature compatibility with createMcpConfigWriter/adapter.ts callers).
 *  `vibeFs` is the IO VibeConfigAccess itself needs, defaulting to the
 *  production node:fs-backed implementation. */
export function createTomlMcpConfigWriter(_fs: HostFileSystem, vibeFs: VibeConfigFs = nodeVibeConfigFs): McpConfigWriter {
  return {
    writeInsrcServer(mcpConfigPath, serverEntry): void {
      const e = serverEntry as Record<string, unknown>;
      const command = typeof e['command'] === 'string' ? e['command'] : 'node';
      const args = Array.isArray(e['args']) ? e['args'].filter((a): a is string => typeof a === 'string') : [];
      const outcome = createVibeConfigAccess(mcpConfigPath, vibeFs).upsertServer({ name: SERVER_KEY, command, args });
      if (outcome.kind === 'refused') {
        throw new HostFileAccessError(`insrc: cannot add the server to ${mcpConfigPath}: ${outcome.reason}`);
      }
    },

    removeInsrcServer(mcpConfigPath): void {
      const outcome = createVibeConfigAccess(mcpConfigPath, vibeFs).removeServer(SERVER_KEY);
      if (outcome.kind === 'refused') {
        throw new HostFileAccessError(`insrc: cannot remove the server from ${mcpConfigPath}: ${outcome.reason}`);
      }
    },
  };
}
