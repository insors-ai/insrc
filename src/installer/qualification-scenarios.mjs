export const installationCoverage = Object.freeze([
  'manual-bundle', 'manual-dev', 'vscode-bundle', 'vscode-dev', 'jetbrains-bundle', 'jetbrains-dev', 'native-control',
]);

export function qualificationScenario(key) {
  if (!installationCoverage.includes(key)) throw new Error('Unknown installer qualification scenario');
  if (key === 'native-control') return { id: key, mode: 'bundle', surface: 'manual' };
  const [surface, mode] = key.split('-');
  return { id: 'install-upgrade', mode, surface };
}
