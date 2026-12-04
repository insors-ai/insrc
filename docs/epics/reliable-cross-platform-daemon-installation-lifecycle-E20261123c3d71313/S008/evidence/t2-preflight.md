# S8 T2 preflight evidence

The integrated qualification entry point on the macOS ARM64 host ran
`installer-qualification-preflight.test.ts` and `production-deadlines.test.ts`
under the trusted `slow-vm` profile. Run `25076c89-00b4-4f4c-a8ac-eaac19ca3c7c`
passed both files and confirmed owned-group cleanup. The before and after
host sentinels matched. The preflight observed Node 22.22.1, npm 10.9.4 and
Java 21.0.12.1. Its selected candidate inputs were disposable preflight
artifacts. The ARM64 host run records preflight observations only; the USB UTM
guest and release candidate still need the combined run in T6.

The retained phase record is
`/tmp/insrc-s8-t2-integrated.A2CLm1yR/evidence-verified/phase.json`. Its four
copied coordinator records carry their byte lengths and SHA-256 digests. It records a
40-minute build, 80 minutes per test file, four hours per coordinator run
and 30 seconds of coordinator cleanup. The native phase ceiling is six
hours, with at least five hours fifteen minutes checked before admission.
The isolated real-store dispatch fixture passed all three cases under the
admitted profile, and `installerHostDriverJar` compiled the JetBrains
fixture with its configurable readiness deadline.

Run `c5ff1bc4-7b6b-47a4-b548-a72b11644bf2` independently passed the selected
real manager/worker/private npm profile case and the detached wrapper case
under `slow-vm`. Each file reported one passing case and the coordinator
confirmed actor closure. The normal-profile scoped deadline and protocol
tests passed in `e68f86fa-c51a-496b-9658-7e50bc2552b4`.

After the plan revision, host-smoke run `3428551a-014f-4cbe-9afd-d936bc9a65aa`
passed both preflight and production-deadline files again. Its phase report
labels the scope `host-smoke`, links four hashed coordinator records, and
confirms matching host sentinels and owned cleanup. The record is at
`/tmp/insrc-s8-t2-integrated.A2CLm1yR/evidence-revised/phase.json`.

Host-smoke run `bd41383b-ad8e-4f9b-a79a-dae91479dcba` passed eight
cases, including all three real-store dispatch cases under the actual
`slow-vm` coordinator with `INSRC_HOME` set. The earlier retry
`b2c6b502-13a0-4588-a47b-7d8a7b8a2f41` failed at the LMDB fixture socket
because it inherited the phase home. Each real-store child now selects its
own short, existing fixture home explicitly. The phase record at
`/tmp/insrc-s8-t2-integrated.A2CLm1yR/evidence-final-retry/phase.json`
records the requested baseline separately from the measured environment,
matches the before/after host sentinels, and confirms owned-group closure.
Its four evidence digests were verified against the copied files. The
real-store TAP log is retained at
`.insrc/tmp/test-harness/runs/bd41383b-ad8e-4f9b-a79a-dae91479dcba/1-src_daemon___tests___store-failure-dispatch.test.ts.log`.

The containment recheck at `259050e38` passed all eight cases in host-smoke
run `409e297f-cbe6-4273-8996-5351da71884f`. The preflight cases rejected a
substitute socket name both with and without an occupied `daemon.sock`,
and rejected a broken link at the actual endpoint. The real-store case
compared the server's reported socket with the fixture home's `daemon.sock`.
Its TAP diagnostic recorded the fixture root
`/private/tmp/insrc-s8-t2-integrated.A2CLm1yR/scratch/isd-0jytHa` beneath the
admitted scratch directory. The coordinator confirmed owned-group closure,
the fixture root was removed, and the host sentinels matched. The four copied
evidence digests match the retained phase report at
`/tmp/insrc-s8-t2-integrated.A2CLm1yR/evidence-endpoint/phase.json`.

`compileTestKotlin --rerun installerHostDriverJar` recompiled the JetBrains
fixture successfully under Java 21. The retained Gradle log is
`/tmp/insrc-s8-t2-final.R8HwBqdR/jetbrains-driver-recompiled.log` with SHA-256
`c0c0543e6e5d00478f49f3c94eb5d6fcfe1fa75bcd821c7cf2b40275a23cc245`.
