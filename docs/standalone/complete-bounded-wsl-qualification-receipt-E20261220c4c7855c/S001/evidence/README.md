# Windows and WSL qualification evidence

Sequence 25 qualified the cold-built source candidate `2f6b693a57938dd886b36486ccaa4d6c08a2734f`. Windows closed the controller in 264,758 ms with 9,607 ms remaining in the signed interval. The controller saved the 267-byte confirmation after the pre-disposal and provisional terminal exports and supervisor closure.

- [Qualification summary](windows-wsl-qualification.json)
- [Windows cold build and native PowerShell checks](raw/windows-cold-build.json)
- [Windows enrollment](raw/windows-enrollment.json), [observed candidate](raw/observed-candidate.json) and [pre-qualification floor](raw/wsl-prequalification-floor.json)
- [Windows controller run and timing](raw/windows-matrix-result.json) and [Linux disposition and final floor](raw/wsl-disposition.json)
- [Readiness](raw/readiness.json), [full pre-disposal export](raw/pre-disposal.json.gz), [provisional terminal export](raw/terminal.json), and [final controller receipt](raw/controller-result.json)
- [Bootstrap public policy](raw/bootstrap-policy.json), [signed public trust record](raw/signed-trust.json), and [signed qualification request](raw/signed-qualification-request.json)

Decompress `raw/pre-disposal.json.gz` before calculating its SHA-256. The uncompressed export contains this candidate's plan, all 70 outcomes, actor and fixture closure, and sealed correspondence evidence. The verified terminal file records 432 removed entries with confirmation pending. The final receipt confirms deletion, and the inspection records the original fixture directory absent.

The Windows timestamps record readiness, pre-disposal export, terminal export, and final receipt write milestones. The signed trust record and request are scoped to this completed run. Each retry requires a fresh grant above the observed qualification floor and a fresh signed interval. Sequences 23 and 24 stopped before consuming the grant because unattended Ubuntu updates changed the measured tool binaries. Sequence 25 followed a cold rebuild, inventory export and enrollment with a refreshed toolchain.
