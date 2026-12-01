/** Portable standard Markdown fixtures; never derived from an uncommitted Git ref. */
export const datedRollbackSources = [
 { name:'dated', source:'# Portable dated 🧪\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nOriginal release body.\n\n## Undated\n\nLegacy body.\n', oldCodec:true },
 { name:'datedEmpty', source:'# Portable empty 🧪\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\n<br />\n\n## Undated\n\nLegacy release body.\n', oldCodec:false },
] as const;
