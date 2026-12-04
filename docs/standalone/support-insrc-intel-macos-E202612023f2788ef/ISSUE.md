<!-- insrc:artifact ISSUE-3f2788efc2c14c4a -->

# Support insrc on Intel macOS

## What was asked

Provide native insrc installation and daemon operation on Intel macOS. In the Intel Sequoia VM, the v2 backend at 144ab1a48 built successfully, but daemon-ctl.sh start returned “Node runtime target is not qualified: darwin-x64” [c1].

## Why

The tested v2 launcher excluded Intel macOS from runtime qualification [c1]. LanceDB 0.40.0 also failed to load its missing Intel macOS Node binding [c1, c3]. The installer branch pins the same LanceDB version [c2].

## Change

Support a fresh Intel macOS installation with qualified Node and native dependencies. Verify daemon start, IPC status, shutdown, and the project-memory suite on Intel Sequoia. Provide Intel installer artifacts with the same verification as existing releases [c1].

## Citations

- **[[c1]]** `step-output` `s1`
- **[[c2]]** `doc` `package.json:33`
- **[[c3]]** `doc` `https://registry.npmjs.org/@lancedb%2flancedb/0.40.0`
