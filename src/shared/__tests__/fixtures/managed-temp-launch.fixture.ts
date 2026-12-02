import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { Duplex } from 'node:stream';
import { openManagedTempAuthority } from '../../managed-temp-authority.js';
import { MANAGED_TEMP_LAUNCH_MODE, ManagedTempOwnership, currentManagedTempOwner } from '../../managed-temp-ownership.js';
import { readProcessIdentity } from '../../daemon-process.js';
import { runManagedTempProcess } from '../../process-group.js';

const [mode, state, checkout, binary, payloadMarker] = process.argv.slice(2);
if (!mode || !state || !checkout || !binary || !payloadMarker) throw new Error('Missing launch fixture parameters');
const authority = await openManagedTempAuthority(state);
const scope = await authority.resolve(checkout);
const owner = currentManagedTempOwner();
const ownership = new ManagedTempOwnership(authority, { leaseMs: 2000, launchSupervisor: binary });
const lease = await ownership.allocate(scope, 'scratch', owner);

if (mode === 'before-spawn' || mode === 'before-bind' || mode === 'armed-no-go') {
  const reservation = await ownership.reserveLaunch(lease.leaseId, owner);
  if (mode !== 'before-spawn') {
    const native = spawn(binary, [
      MANAGED_TEMP_LAUNCH_MODE, reservation.receiptDirectory, reservation.token, String(owner.pid),
      process.execPath, '-e', 'require("node:fs").writeFileSync(process.argv[1], "unexpected exec")', payloadMarker,
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
    const gate = native.stdio[3] as Duplex;
    const [ready] = await once(gate, 'data') as [Buffer];
    if (!ready.toString().startsWith(`WAITING ${reservation.token} `)) throw new Error('Native launch never reached the gate');
    if (mode === 'armed-no-go') {
      const identity = native.pid === undefined ? undefined : readProcessIdentity(native.pid);
      if (identity === undefined) throw new Error('Cannot identify fixture monitor');
      const proof = { owner, monitor: { pid: identity.pid, identity: identity.startedAt } };
      await ownership.bindBorrower(reservation.reservationId, proof);
      await ownership.armBorrower(reservation.reservationId, proof);
      await ownership.reserveLaunch(lease.leaseId, owner);
    }
  }
  process.exit(23);
}

await runManagedTempProcess(ownership, lease.leaseId, process.execPath, [
  '-e', `
    const grandchild = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
    const info = { child: process.pid, grandchild: grandchild.pid };
    require('node:fs').writeFileSync(process.argv[1], JSON.stringify(info));
    setInterval(() => {}, 1000);
  `, payloadMarker,
], { timeoutMs: 20_000 });
