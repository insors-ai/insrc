export const USB_MACOS_PHASE_MS: number;
export function installerFixtureWaits(platform?: NodeJS.Platform): Readonly<{
  storeMs: number;
  readinessMs: number;
  scenarioMs: number;
}> | undefined;
export function installerHostModes(platform?: NodeJS.Platform, mode?: string): ('bundle' | 'dev')[];
