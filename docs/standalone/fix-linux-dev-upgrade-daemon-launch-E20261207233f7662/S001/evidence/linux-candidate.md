# Corrected native Linux candidate

On December 7, 2026, the native OrbStack ARM64 publisher staged the corrected Linux candidate from a clean, isolated checkout. Its source commit `a90adf0977c6a89b921eedfb2dd2fca3380414f2` contains the same four corrected file objects as `aa22bbb53`. The predecessor remains `3d7866a8090a610a3998488f21fd8754f8dba190`.

| Evidence | Verified value |
| --- | --- |
| Candidate seal | `f7c82941625ff3281bb4564d709f801976a417b0638ad9226ec2467d6c764152` |
| Native publisher run | `7b21f1f2-94e3-45b3-8c6a-eccbd8204b0e` |
| Runtime | Node 22.22.1, npm 10.9.4, ABI 127 |
| VS Code packages | 0.5.25 predecessor, 0.5.26 successor |
| JetBrains packages | 0.5.3 predecessor, 0.5.4 successor |
| Verification record SHA-256 | `37f3af234870c9af21c1ad21e0786c9ebb324b5a629b131382df29c4d97c6ac5` |

Independent in-guest verification matched all 13 artifact digests, checked the publisher's confirmed owned-process closure and released checkout lease, and reproduced the protected installation fingerprint. The original Linux candidate and its receipts remain available under seal `70d3dd85b5af2a1d56b72bfbbf1ea3c79a59d8e600848c4f1d1aaf5462ed93d0`. The corrected seal is the subject of the two packaged IDE dev-upgrade retests.

## Staging capacity and ownership

The publisher recorded 12 GiB available on the OrbStack guest filesystem at its 10:50:11 IST start. At 11:32:23 IST, while the publisher was still active, the host's `df -h '/Volumes/VM DISK'` showed 11 GiB available on the USB volume (`/dev/disk5s1`, 233 GiB total, 221 GiB used). The native publisher finished at 11:49 IST.

Before staging, the recorded recovery confirmed the prior JetBrains dev test scope had closed and retained its receipt, logs and candidate. Only its two reproducible generated dependency trees were reclaimed. The pre-stage recovery record SHA-256 is `057026e01d22b10934decb3aebbed4b42980437d3de8c97a6cae83e25c07a47f`.

The qualification archive indexes the inventory, publisher record, cleanup record, publisher log and independent verification under `lifetime-admission/linux/broker-timing-stage-result`.
