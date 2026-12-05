export const installationCoverage: readonly [
  'manual-bundle', 'manual-dev', 'vscode-bundle', 'vscode-dev', 'jetbrains-bundle', 'jetbrains-dev', 'native-control',
];
export function qualificationScenario(key: typeof installationCoverage[number]): {
  id: 'install-upgrade' | 'native-control';
  mode: 'bundle' | 'dev';
  surface: 'manual' | 'vscode' | 'jetbrains';
};
