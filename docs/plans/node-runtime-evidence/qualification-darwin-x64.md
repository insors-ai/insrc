# Intel macOS source-runtime qualification: incomplete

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
The follow-up below identifies an existing VM-local build for continued Intel
qualification; a new native compilation is not required on this VM.
Fresh canonical installation, post-promotion regressions and BUILD approval have
not run, because the native prequalification prerequisite failed.


## Existing image build found and verified, 2026-12-06

The image already contains a working x86_64 build at
`/Users/subho/.insrc-intel-lance/native/lancedb.darwin-x64.node`. The first
qualification checked only the clean npm dependency tree and missed this
separately built component. Its absence from that tree does not establish that
the VM lacks a usable binding.

- Source tag `v0.40.0`, commit `b1b080b97c3edd2fd9f2aae8a3b71ff19487b1f8`.
- Native SHA256 `ccda535e9054454a53bc63f546d4769e38b3e020142862746894c03284f18cde`.
- Mach-O x86_64, built using the retained Rust 1.97.0/protoc 36.2/pnpm 11.1.1 recipe
  with the ci profile. The only current source change is three Cargo.lock local
  package version rows from 0.40.0-beta.12 to 0.40.0; its patch is retained.
- Under the same authenticated owned Node 22.22.1/ABI 127, **all five required
  native modules load**, and a disposable LanceDB test passes table write,
  vector search, close and persisted reopen checks.
- The test first used the upstream loader's explicit native-path selection, then
  repeated with that environment variable unset and a temporary version 0.40.0
  `@lancedb/lancedb-darwin-x64` package pointing at the same binary. Both passed.
  The temporary package and disposable databases were removed after exact child
  wait. The existing user installation, binary and user databases were unchanged.

[Recheck evidence](../../standalone/qualify-pinned-intel-macos-source-runtime-E20261205fdc04e14/S001/evidence/existing-intel-lance-2026-12-06/existing-lance-package-recheck-result.json)
retains the new results, architecture/hash/source provenance, build recipe and
historical logs. Those older logs contain failed project-memory cases, including
one crash-boundary timeout; the new smoke does not claim those cases are fixed
or passing.

Use this existing native build for further qualification on this VM. The
remaining installation concern is selecting and retaining this dependency in
fresh isolated deployments: unmodified npm ci still does not install it. These
successful local checks do not yet establish canonical installer delivery,
public Intel policy promotion, managed-temp production enablement or completed
T6 acceptance.
