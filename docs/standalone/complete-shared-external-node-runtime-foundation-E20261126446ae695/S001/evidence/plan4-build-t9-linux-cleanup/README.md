# T9 correction after Linux native cleanup failure

The Linux execution at `6d8bd5a35d296e3b5d43f3e83156b2bc89425f77`
passed live official Node acquisition, protected publication and interrupted-root
finalization, zero-request same-inode offline reuse, real `/usr/bin/dash`
SIGINT/SIGTERM/SIGHUP bootstrap checks, fresh source npm/build, native module
imports, installed-manager inspection and writable SDK checks. Its overall
result is **fail**, because final owned fixture cleanup retained its home.
The original foreground session `95520` exited 1; the native and source-worker
actor scopes reported positive closure. This is not a Linux qualification pass.

The read-only metadata audit found 156,105 entries, no unsafe owner/device/mode
or special-file entries, and 24 multiply linked names. Eleven inode pairs are
node-gyp outputs at `node_modules/<package>/build/Release/<file>.node` or `.a`
and the corresponding `build/Release/obj.target/<file>`; the remaining pair is
esbuild. Each inode has exactly two names inside the captured checkout. The
previous link helper declared only esbuild, while the common cleanup preflight
rejects undeclared multiply linked files. The focused expected-red regression
reproduces that rejection. The original nested cleanup exception was not
serialized; this diagnosis uses retained metadata, the actual rejection
predicate and the reproduced filesystem shape.

The correction extends `_dev-fixture-links.ts` at the existing declaration seam.
It reuses `capture.allowFixtureHardlinkPair` for the exact Release/obj.target
shape, including scoped and nested packages and static archives. That primitive
still requires two distinct captured regular names, the same inode/device/owner,
and exactly two links. Unknown shapes, mismatched companions and third/external
aliases remain rejected. Cleanup still waits for original actors/resources,
performs its complete nofollow preflight before directory chmod, and unlinks the
declared names without opening or chmodding their shared inode. Production
runtime and application verifiers are unchanged; their hardlink rejection is
not relaxed. No public contract, entity relationship or UX changes.

Evidence retained here:

- `baseline/`: raw report/log/journal archives and digest manifests for the
  successful Mac execution and failed Linux execution at the original `6d8…`
  source. Archives contain reports, logs and the exact operator launcher, with
  no SDK, native binaries, node_modules or application payload copies.
- `baseline/linux-retained-home-read-only-audit.json`: metadata only; the failed
  home `/home/insrctest/i29-k5fi9haj/q/iq-9xb5Ta/hjzmbO2` was not adopted,
  chmodded, unlinked or retried. Linux was stopped normally after export.
- `baseline/macos-raw-audit.json`: 73 exported records, 46 matching original
  admission/close/disposal identities, two passing native bootstrap cases,
  verified source-worker closure/inventory digests and original home disposal.
- `baseline/utm-current-save.json`: current Mac VM saved and paused; the earlier
  save file was retained at the same inode before resolving UTM's exclusive
  save-file collision. No force shutdown or state discard.
- `expected-red/`: original run `eaa15fba-1246-46b1-be80-fb2b1591a1e3`, one
  expected failure against the old helper, with positive original actor closure.
- `focused-green/`: original run `267ed14e-7c60-49a0-a717-ff9507046f44`, both
  new tests passed with no failures/skips and positive original actor closure.
  Coverage includes real filesystem pairs, held resource/child closure, and
  third-external, mismatched and unrelated pair rejection before root chmod.
- `analysis.json` and `source-callers.txt`: completed `insrc_analyze_step` reuse
  analysis plus direct caller lookup. The graph's inferred callers were
  incomplete; source lookup adds the JavaScript native qualifier call site.

The old 343-case scoped sweep and 22 controller cases retain their original
source pins. Surrounding checks, a current full scoped regression, registered
T9 validation and subsequent T10 native acceptance are still required after
this correction. The Mac baseline is an actual pass at `6d8…`, not silently
relabeled as a new execution. Final Story BUILD approval remains human-gated.
Windows and x64 native qualification, daemon activation and the S4/S5 installer
handoff remain separately owned. Host v2/Ollama and all uncertain old roots are
untouched.
