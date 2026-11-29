# T9 draft: esbuild fixture pair disposal

Draft only. Source base `756176a8556f20f4b0c2acf9def4039fc3af65d5`; not applied or execution-validated while original full regression is active.

The actual source checkout/npm-ci/native-probe/installed-manager test succeeded, but common disposal rejected the POSIX esbuild postinstall optimization: two names under the same captured private fixture point to one regular-file inode. The separate SDK was disposed; the failed fixture remains preserved. This is a test-fixture integration correction within existing T9, not a product runtime acceptance/recovery change. Canonical runtime verification continues to reject every hardlink.

The original fresh home owns zero or more disjoint declared pairs. Each pair has exactly two distinct normalized paths strictly beneath that home, one captured dev/inode/current UID and exactly two links. Neither name may belong to another pair. The dev link policy declares only the known `node_modules/esbuild/bin/esbuild` shim and its `@esbuild/<host-platform>-<host-arch>/bin/esbuild` peer. It does not unlink or chmod during declaration.

Original retained children/groups and resource-close barriers precede the common nofollow preflight. Both captured members must be observed, remain regular files with the original identity, and have link count two before any directory mode restoration. A missing/replaced member, third alias, outside name or undeclared multiply-linked entry retains the root. Disposal unlinks the two original names with expected counts two then one; it never opens a linked inode for writing or chmods a file. Directory-only restoration remains confined to the original fresh root. The retained failed fixture is not retroactively adopted or repaired.

Proposed meaningful tests: actual known esbuild pair survives an unresolved resource barrier and original child shutdown, then disposes; outside/duplicate declarations refuse; unknown and third-external aliases retain before chmod; missing/replaced captured members retain; failed original resource closure retains both aliases. Final whole scoped regression and exact raw actor/TAP evidence remain required.
