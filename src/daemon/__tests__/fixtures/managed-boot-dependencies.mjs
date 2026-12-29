// Load the compiled application and stores in a fresh installed process.
// Stop immediately after the real store-owner declaration, before services run.
import { appendFileSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const record = phase => {
  if (readFileSync(process.env.INSRC_BOOT_TEST_GRANT, 'utf8') !== 'session') {
    throw new Error(`Unexpected ${phase} before the final live-owner grant`);
  }
  appendFileSync(process.env.INSRC_BOOT_TEST_TRACE, phase + '\n');
};
globalThis[Symbol.for('insrc.fixture.boot-trace')] = record;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'lmdb' || specifier === '@lancedb/lancedb') record('native-store');
    return next(specifier, context);
  },
  load(url, context, next) {
    const mode = process.env.INSRC_BOOT_TEST_MODE;
    if ((mode === 'source' && url.endsWith('/out/daemon/application.js'))
      || (mode === 'migration' && url.endsWith('/out/daemon/upgrade-hooks.js'))) {
      const name = mode === 'source' ? 'startDaemon' : 'runUpgradeHooks';
      return { format: 'module', shortCircuit: true, source: `
        import { operationTimeBudgets } from '../installer/operation-time-budgets.mjs';
        export function ${name}(boot) {
          process.stdout.write(JSON.stringify({ profile: operationTimeBudgets().profile, admitted: boot?.qualificationTimingAdmitted === true }));
        }` };
    }
    if (url.endsWith('/out/shared/paths.js')) record('paths');
    if (url.endsWith('/out/db/graph/store.js')) record('graph');
    const result = next(url, context);
    if (!url.endsWith('/out/daemon/application.js')) return result;
    const marker = 'declareLiveStoreOwner();';
    const source = String(result.source);
    if (!source.includes(marker)) throw new Error('Compiled application owner declaration is missing');
    return { ...result, source: source.replace(marker, `${marker}
      globalThis[Symbol.for('insrc.fixture.boot-trace')]('declare-live-store-owner');
      if (PATHS.insrc !== boot.location.home) throw new Error('Application paths were captured from a different home');
      const { operationTimeBudgets } = await import('../installer/operation-time-budgets.mjs');
      const { managedReadyFrame } = await import('./managed-boot.js');
      const ready = managedReadyEvidence(boot);
      const frame = managedReadyFrame(boot, ready);
      process.stdout.write(JSON.stringify({ ready, profile: operationTimeBudgets().profile,
        admitted: boot.qualificationTimingAdmitted === true, qualificationTiming: frame.qualificationTiming }));
      return;`) };
  },
});
