# Linux ARM64 exact installer qualification

All seven Linux cases passed on Ubuntu 22.04.5 ARM64 in OrbStack on December 8, 2026. The corrected candidate seal was `f7c82941625ff3281bb4564d709f801976a417b0638ad9226ec2467d6c764152`. The predecessor was `3d7866a8090a610a3998488f21fd8754f8dba190` and the successor was `a90adf0977c6a89b921eedfb2dd2fca3380414f2`. The release-owned runtime was Node 22.22.1 with npm 10.9.4 and ABI 127.

| Case | Exact run | Receipt SHA-256 | Archive entry under `lifetime-admission/linux/` |
| --- | --- | --- | --- |
| Native control | `d4f1b7d1-02f1-4d7b-9ca3-fd36efa795ff` | `b4d92866043fa3d7b6bbf8ff36d107a2f1dd41009214599001b7e6ac786f0883` | `broker-timing-native-control` |
| Manual bundle | `926c789f-a5d3-478c-a36a-2eb0f29e7ab2` | `c57dfbb1d46463b17857d95fd974671b939f79881f79fef18b46b240b855afcf` | `broker-timing-manual-bundle` |
| VS Code bundle | `6079819c-2377-451d-9335-3162c7a66241` | `93410e1f86f693fbaaeda4061af7a9200e747e31bb3823e363c755769c5ff64d` | `broker-timing-vscode-bundle` |
| JetBrains bundle | `bcc756b7-b247-40b9-bf38-d2fb720f9fcc` | `f0b47b7942362414aeb83e39c7d4ee40a8304347bda2b5aed56b148eadf43093` | `broker-timing-jetbrains-bundle` |
| Manual dev | `68f179c7-6f9e-4e85-b6ff-f39b3349ea5d` | `ac6cb32f2246d7ecd17377c3d27c042fd79057d1ed29da8d0e2f6d57d110a2c6` | `broker-timing-manual-dev-network-retry` |
| VS Code dev | `59ea0b4d-d13f-4abf-9320-9af1ac0e7dce` | `771bf6bc8cbd18077a134596af4f6ca6f347db0e9d613523a3d2e56540b472bc` | `broker-timing-vscode-dev-post-reboot` |
| JetBrains dev | `334461b5-ef9f-4557-9429-1ccfd15efc8c` | `a5477eeaa9cf4470cc02c4958b302649abb43e48e93681c48587901fd9cf7ae2` | `broker-timing-jetbrains-dev-network-retry` |

Each receipt matched the archive index and the same candidate seal. All referenced files matched their recorded digests. All runs completed before their recorded deadlines, confirmed owned cleanup, and preserved the protected installation fingerprint.

The manual dev case also supplied a live read-only VS Code gateway observation. The same editor host running the sealed 0.5.26 VSIX issued Detailed Status requests to both daemon instances at the same socket address. The daemon instance and socket inode changed on upgrade. The observer result SHA-256 is `2cd3bc019779d50787bc83fe8f99e3e1735e742b99868ef749921c221795a474`. Its archive entry is `lifetime-admission/linux/broker-timing-vscode-gateway-observation`.

The archive retains the interrupted attempts and recovery records. macOS validation is paused and Windows is deferred. The cross-platform task and local promotion remain open.
