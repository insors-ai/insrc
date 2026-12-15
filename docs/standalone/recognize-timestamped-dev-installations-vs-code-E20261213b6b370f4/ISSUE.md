<!-- insrc:artifact ISSUE-b6b370f4f118e5d7 -->

# Recognize timestamped dev installations in VS Code and JetBrains

## Reproduction

Use the packaged extension or plugin to install a dev daemon on macOS or Linux. The installer starts the daemon from a direct child such as ~/.insrc/daemon-202612130002, and packaged inspection reports it ready. In VS Code run Upgrade Daemon after that install. On Linux and macOS the command failed before opening the shared installer terminal. In JetBrains on Linux the native terminal completed installation and the plugin failed to recognize the ready daemon. Terminal-driven dev installation and upgrade passed. [c3] [c4] [c5]

## Root cause

VS Code's validInspection and JetBrains' InstallerProtocol.installation both derive the selected release directory from home/releases/<releaseId> before validating managerEntry and the optional mcpEntry. The timestamped dev layout returns a manager and MCP entry from the selected daemon directory under the installation home. Both adapters therefore reject a valid inspected dev installation. This blocks callers that need the validated selection for readiness or subsequent lifecycle actions. [c1] [c2] [c3] [c4] [c5]

## Fix intent

Make both adapters recognize the canonical dev manager and optional MCP paths under the same selected daemon version. Preserve the supported release-directory layout, and keep the existing runtime containment, endpoint, installation identity, and launch-correlation requirements. Verify both modes in focused adapter regressions, including rejection of entries outside the selected version and of mismatched installation identities. Recheck native IDE dev install and upgrade on macOS and Linux with the VMs run separately. [c1] [c2] [c6]

## Citations

- **[[c1]]** `code` `vscode-plugin/src/installer-control.ts:105`
- **[[c2]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerProtocol.kt:81`
- **[[c3]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/mac-vscode-dev-upgrade-block.json`
- **[[c4]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/linux-vscode-dev-upgrade-block.json`
- **[[c5]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/linux-jetbrains-dev-readiness-block.json`
- **[[c6]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControlTest.kt:23`
- **[[c7]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/linux-dev-after-space-phases.jsonl`
- **[[c8]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/mac-manual-dev-confirmed.txt`
