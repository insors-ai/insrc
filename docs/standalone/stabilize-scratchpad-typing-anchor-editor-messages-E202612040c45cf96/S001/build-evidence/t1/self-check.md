# Task 1 self-check

The pane uses one 48px footer below a scrolling editor/recovery region. Existing primary/day live-region nodes retain their ownership. Asset errors now participate in the existing action-failure guard, so receipts and apply acknowledgements cannot erase them.

Find uses the scrollport client area for viewport queries, reveals and fixed caption/prose/date overlays. The coordinates account for CSS zoom and exclude scrollbars. Public block-control positioning leaves room for the controls to flip inside the compact document gutter, preserving trusted date selection and reachable hit targets.

Verification: six focused test files pass in owned run `e59a91ac-bdb9-4d37-a9cc-f98b08e36f42`; individual TAP logs, results and cleanup are retained here. Strict production host and browser typechecks pass. Trusted browser tests cover prose and real CodeMirror typing/IME, hidden native versus visible themed virtual cursors, blur/lock, editor-foreground fallback, keyboard scrolling of long alerts, fixed geometry and inner Find navigation at 280/320/900px and 100/200 percent zoom. Existing date pointer selection/copy/explicit Send, toolbar, assets and recovery regressions pass. Runtime screenshots were inspected for light, dark and contrast palettes.

Limits: browser evidence only. No native full-bound timing/crash-recovery claim, no two-second scheduling activation and no package installation. Those remain later tasks of this approved plan.
