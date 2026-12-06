# Intel macOS source-runtime qualification: failed

Story `fdc04e1480935f0b/s1`, 2026-12-06. **Intel macOS remains disabled.**
The approved qualification design was admitted for build, but its native
prequalification failed. No canonical policy, generated client assets, dependency
versions, installed user daemon or user databases were changed. The Story and
managed-temp T6 remain unfinished.

The clean Intel VM checkout used source commit
`2f763e63445c811eae5215975a992d9d1435043d`, macOS 15.8.3 (24H241), x86-64,
Xcode Command Line Tools, a private HOME and the authenticated official archive.
Only a separate bootstrap fixture enabled the Intel target; the source checkout
and public policy remained disabled.

- Archive SHA256: `07b13722d558790fca20bb1ecf61bde24b7a4863111f7be77fc57251a407359a`.
- Actual owned Node 22.22.1, bundled npm 10.9.4, native ABI 127.
- Real `npm ci` installed 675 packages, with lifecycle scripts enabled.
- The real full build completed, including TypeScript, tools typechecking,
  the native Darwin lifecycle and managed-temp helpers, and asset copying.
- Build run `f3993848-1421-4075-874a-d723e456113e` recorded
  `confirmedClosed: true` with no cleanup/evidence errors.
- An external script-shell observer recorded 30 lifecycle commands. Every
  command used the expected absolute owned Node/npm paths and resolved PATH Node
  to that same executable. NODE_OPTIONS/NODE_PATH were absent. Hostile Node/npm
  sentinels were never executed.
- Independent native loads passed for `tree-sitter`, `lmdb`, `fs-ext` and
  `@duckdb/node-api`. Loading `@lancedb/lancedb` 0.40.0 failed because neither
  `@lancedb/lancedb-darwin-x64` nor a universal binding was installed.

The [retained evidence](../../standalone/qualify-pinned-intel-macos-source-runtime-E20261205fdc04e14/S001/evidence/intel-prequalification-2026-12-06/pre-evidence-summary.json)
includes exact source/input/output fingerprints, raw npm/build/native failure
logs, lifecycle identities, installed LanceDB package metadata, child closure,
the external driver and file hashes. Its guardian waited for the exact child;
this was a native module failure, not a timeout or incomplete build.

This is a package support gap, not evidence of the optional-dependency npm bug
mentioned by the generic native loader. The installed package declares no Intel
macOS optional dependency. The [upstream 0.40.0 target list](https://github.com/lancedb/lancedb/blob/v0.40.0/nodejs/package.json)
also omits `x86_64-apple-darwin`. A [maintainer clarification](https://github.com/lancedb/lancedb/issues/3149)
states that macOS prebuilt npm binaries remain Apple Silicon only and points
Intel users toward building from source. The issue page was checked on 2026-12-06;
its November 27 maintainer update documents this policy.

The approved LLD permits target qualification/promotion and generated asset
updates; it does not supply a reproducible LanceDB native build, authenticated
artifact delivery or source-installer integration. Do not enable Intel from a
hand-copied binary, swap dependency versions or bypass the five-module smoke.
Continuing on Intel needs that additional tracked packaging design; alternatively
use a supported native arm64 macOS deployment for managed-temp T6 acceptance.
Fresh canonical installation, post-promotion regressions and BUILD approval have
not run, because the native prequalification prerequisite failed.
