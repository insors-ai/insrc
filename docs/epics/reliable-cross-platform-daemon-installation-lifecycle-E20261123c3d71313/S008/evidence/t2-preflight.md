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
