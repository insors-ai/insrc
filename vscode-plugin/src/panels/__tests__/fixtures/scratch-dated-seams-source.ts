/** Exact small rich source shared by browser and native S004/t1 probes. */
export const DATED_SEAMS_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
export const DATED_SEAMS_SOURCE = '# Dated compatibility\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nBody release.\n\n- First item\n- Second item\n\n| Name | Value |\n| --- | --- |\n| release | ready |\n\n![alt](assets/dated-probe.png "Caption release")\n\n'
  + Array.from({ length: 16 }, (_, index) => `Fixed small-probe padding ${index}.`).join('\n\n')
  + '\n\n### 2026-12-01T18:30:00.000+05:30\n\n```text\nfunction release() {\n  hidden release\n}\n```\n\n## 2026-11-30\n\n### 2026-11-30T18:30:00.000+05:30\n\nOlder body.\n\n## Undated\n\nLegacy body.\n';
