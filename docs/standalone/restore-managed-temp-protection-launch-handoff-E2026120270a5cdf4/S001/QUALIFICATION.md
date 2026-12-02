# Managed temp correction qualification

The qualified path uses Node 22.22.1 on Linux 7.0.0-44-generic, a Unix socket that supports `SO_PEERPIDFD`, and the native `managed-temp-v2` supervisor. The MCP launch route additionally requires a host that supports form elicitation for command approval. Direct allocation continues to use the storage readiness check.

Coordinated test run `3f8e4cec-4d2a-4907-a231-ae1233796e93` built the backend and passed 55 cases across seven focused files. The storage fixtures recorded authority device `66305` and payload device `46`.

## Coverage

- The MCP fixture uses real daemon and stdio MCP processes. It exercises allocation, preparation, host approval of the exact argv, execution with the allocated temporary directory, verified drain and release. Wrong owners, other checkouts, replay, declined commands and unavailable launch capabilities fail closed. See [MCP and IPC fixture](../../../../src/mcp/__tests__/managed-temp-ipc.test.ts).
- The native fixture exercises a gate that receives an invalid authorization, competing bound monitors, and launcher death with a detached grandchild. Missing or mismatched drain evidence leaves armed reservations protected. See [native launch fixtures](../../../../src/shared/__tests__/managed-temp-launch.test.ts).
- Independent producer and cleanup worker fixtures use tmpfs for payload and ext4 for authority state on the qualification host. A producer saves evidence and releases its lease under a hold. A worker grants a claim without publishing its ID. A reopened authority discovers the claim and preserves the evidence until the result is verified. Exhaustion is injected at separate payload and authority write boundaries. See [storage and process fixtures](../../../../src/shared/__tests__/managed-temp-qualification.test.ts).
- The isolated upgrade changes an existing `0775` parent to `0755` without replacing its inode or changing the stored files or their modes. The live `/tmp/.insrc` on the qualification host remains `0775` and requires the explicit [provisioning procedure](../../../daemon.md#provision-an-existing-managed-temp-parent).

## Consumer contracts

- Cleanup consumes `listScopes()` for verified scopes and per-scope faults, `listCleanupClaims()` for durable restart recovery, and `retentionAnchor` for elapsed-time calculations after reboot. A worker must provide a qualified claim-bound receipt verifier before settling a removal. The native containment, worker scheduling and removal-proof producer belong to the cleanup story.
- Steering uses `insrc_temp_readiness` with the intended operation. Supervised work uses `insrc_temp_prepare_launch` followed by `insrc_temp_run_launch` on the same MCP owner and releases only after verified quiescence. Opt-in and packaged steering remain part of the steering story.
- Producer adoption consumes the installed authority and provisioned parent. Existing evidence and logs remain in place during the upgrade. If a legacy producer recreates the parent with shared write permissions, readiness reports failure until it is provisioned again. Producer cutover remains a separate story.
