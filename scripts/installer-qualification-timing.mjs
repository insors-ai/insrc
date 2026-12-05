import { operationTimeBudgets, qualificationAdmitted } from '../src/installer/operation-time-budgets.mjs';

const minute = 60_000;
export const SLOW_GUEST_PHASE_MS = 360 * minute;
export const USB_MACOS_PHASE_MS = SLOW_GUEST_PHASE_MS;
const slowGuestHeadroomMs = 315 * minute;
const slowWaits = Object.freeze({ storeMs: 120_000, readinessMs: 10 * minute, scenarioMs: 60 * minute });

/** Positive-path fixture waits. An ambient environment variable cannot admit the profile. */
export function installerFixtureWaits(platform = process.platform) {
  if (platform !== 'darwin' || !qualificationAdmitted() || operationTimeBudgets().profile !== 'slow-vm') return undefined;
  return slowWaits;
}

export function verifySlowGuestQualificationTiming({ platform, coordinator, concurrency, supervisorMs, remainingMs, scenariosPerFile }) {
  const policy = operationTimeBudgets();
  if (!['darwin', 'linux'].includes(platform) || !qualificationAdmitted() || policy.profile !== 'slow-vm') {
    throw new Error('Native slow guest qualification requires the admitted slow-vm profile');
  }
  if (concurrency !== 1 || Object.entries(policy.coordinator).some(([name, minimum]) =>
    !Number.isSafeInteger(coordinator?.[name]) || coordinator[name] < minimum)) {
    throw new Error('Native slow guest coordinator must be serial and preserve all slow-vm allowances');
  }
  if (supervisorMs !== SLOW_GUEST_PHASE_MS || !Number.isSafeInteger(remainingMs)
    || remainingMs < slowGuestHeadroomMs || remainingMs > supervisorMs) {
    throw new Error('Native slow guest phase needs a six-hour supervisor and at least 315 minutes of headroom');
  }
  if (scenariosPerFile !== 1 || coordinator.fileMs < slowWaits.scenarioMs + coordinator.cleanupMs
    || coordinator.runMs < coordinator.buildMs + coordinator.fileMs + coordinator.cleanupMs) {
    throw new Error('Run one packaged IDE scenario per guest file invocation with independent cleanup headroom');
  }
  return { profile: policy.profile, coordinator, manager: policy.manager, lifecycle: policy.lifecycle,
    native: policy.qualification, waits: slowWaits, supervisorMs, remainingMs, scenariosPerFile };
}

export function verifyUsbMacosQualificationTiming(options) {
  if (options.platform !== 'darwin') throw new Error('USB-backed macOS fixture qualification requires macOS');
  return verifySlowGuestQualificationTiming(options);
}

/** Apply the approved slow case bound to one selected mode per invocation. */
export function installerHostModes(platform = process.platform, mode = process.env.INSRC_QUALIFICATION_HOST_MODE) {
  if (mode === undefined && !installerFixtureWaits(platform)) return ['bundle', 'dev'];
  if (mode !== 'bundle' && mode !== 'dev') {
    throw new Error('Installer host qualification requires one explicit bundle or dev mode');
  }
  return [mode];
}
