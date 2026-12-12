"""Read-only source/coverage audit and durable copies of owned qualification logs.

Run after qualify-s004.mjs closes. Diagnostic runs remain diagnostic.
"""
import hashlib
import json
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
EPIC = ROOT / "docs/epics/present-structured-q-chat-E20261206dd79c329"
RUN = "2e017c7e-b5de-41a8-ba83-9a614ac7f729"


def read(path):
    return json.loads(Path(path).read_text())


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def retain(source, destination):
    source, destination = Path(source), Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        assert destination.read_bytes() == source.read_bytes(), destination
    else:
        shutil.copyfile(source, destination)
    assert digest(source) == digest(destination)
    return str(destination.relative_to(ROOT))


q = read(HERE / ("run-" + RUN) / "qualification.json")
assert q["result"] == "pass" and q["cleanup"]["confirmedClosed"]
assert not (ROOT / ".insrc/tmp/qa-native/native-qualification.active").exists()
for path, expected in q["sourceManifest"].items():
    assert digest(ROOT / path) == expected, path
current = {r["file"]: r for r in q["report"]["results"]}
coverage, unique_prior = [], set()
for story in (1, 2, 3):
    old = read(EPIC / f"S00{story}/evidence/qualification.json")
    cases, before_count, after_count = 0, 0, 0
    for prior in old["report"]["results"]:
        before = ROOT / prior["log"]
        assert digest(before) == old["testLogSha256"][prior["log"]]
        now = current[prior["file"]]
        before_titles = set(re.findall(r"^# Subtest: (.*)$", before.read_text(), re.M))
        after_titles = set(re.findall(r"^# Subtest: (.*)$", (ROOT / now["log"]).read_text(), re.M))
        assert before_titles <= after_titles, (prior["file"], before_titles - after_titles)
        assert now["coverage"]["counts"]["tests"] >= prior["coverage"]["counts"]["tests"]
        unique_prior.update((prior["file"], title) for title in before_titles)
        cases += len(before_titles)
        before_count += prior["coverage"]["counts"]["tests"]
        after_count += now["coverage"]["counts"]["tests"]
    coverage.append({"story": f"s{story}", "oldRun": old["runId"],
                     "files": len(old["report"]["results"]), "priorTopLevelCaseInstances": cases,
                     "oldTestCount": before_count, "currentTestCountAcrossSameFiles": after_count,
                     "missing": [], "countReductions": []})

for binding in q["approvedArtifacts"]:
    artifact = read(ROOT / ".insrc/artifacts" / (binding["id"] + ".json"))
    lifecycle = artifact["meta"]["lifecycle"]
    assert lifecycle["revision"]["number"] == binding["revision"]
    assert lifecycle["revision"]["contentHash"] == binding["contentHash"]
    assert lifecycle["approval"] == binding["approval"]

copied = []
known_runs = {
    RUN, "f815e90c-a42d-4b0e-8a7a-bbcc1eb9e376", "44f7557d-cff3-46c4-80c8-2046145bcc94",
    "58149cb1-d2e8-4d7d-a3a1-dce9b12e4292", "c363067c-b411-4dc1-b47e-0f7c0d5b629c",
    "cbb870a1-06a5-4c1a-a06a-da0e5eeb06bf", "048afb71-56aa-4ba3-b463-7dad583e2367",
    "5adb15d1-84d3-48af-abf2-ea504bfd0ce0", "1fcd0762-3367-41c0-83ca-6948e032bac0",
    "d660dbc3-bac6-4bc9-b45a-0d7f1cded249", "eccbfcca-dcff-4633-8604-229b4d77bc8b",
    "ff30536f-63d4-4721-9be7-8c1082a200e5", "f4caa6cf-f1a1-4be1-bcbe-b76c6450ae1f",
    "f4990c7b-f9b4-4522-9e5a-4b3bcb9fa9e2",
}
for path in [HERE / "builds.json", *HERE.glob("build-record-*.json")]:
    known_runs.add(read(path)["runId"])
for run in sorted(known_runs):
    workspace = ROOT / ".insrc/tmp/test-harness/runs" / run
    assert workspace.is_dir(), workspace
    cleanup = workspace / "cleanup.json"
    assert read(cleanup)["confirmedClosed"], cleanup
    for path in sorted(workspace.iterdir()):
        if path.is_file() and (path.suffix == ".log" or path.name in {
            "results.json", "prepared.json", "cleanup.json", "child-results.jsonl", "qa-bundle-probe.json"
        }):
            copied.append(retain(path, HERE / "coordinator-runs" / run / path.name))
for index, closure in enumerate(q["namespaceClosures"]):
    assert closure["data"]["waitpidECHILD"] and closure["data"]["rootExitCode"] == 0
    copied.append(retain(closure["path"], HERE / ("run-" + RUN) / "namespace-closures" / f"{index:02}.json"))

external = {}
for path, expected in q["evidenceFiles"].items():
    assert digest(ROOT / path) == expected, path
    if not (ROOT / path).is_relative_to(HERE):
        external[path] = expected
for path, expected in q["testLogSha256"].items():
    assert digest(ROOT / path) == expected, path

output = {"runId": RUN, "result": "pass", "frozenSourceFiles": len(q["sourceManifest"]),
          "mappedTaskCases": len(q["mappedTaskCases"]), "predecessorCoverage": coverage,
          "uniquePriorTopLevelCaseIdentities": len(unique_prior), "missingPriorCases": [],
          "nativeLaunches": sum(n["launches"] for n in q["native"]),
          "nativeVerifiedClosures": sum(n["verifiedClosures"] for n in q["native"]),
          "namespaceClosures": len(q["namespaceClosures"]), "externalEvidenceFiles": external,
          "copiedCoordinatorRuns": sorted(known_runs), "retainedFiles": copied,
          "qualificationPolicy": "Only the final complete unprofiled frozen-source run qualifies. All earlier failed, interrupted, fixture and CPU-profile runs retain their original status."}
with (HERE / "post-qualification-audit.json").open("x") as stream:
    json.dump(output, stream, indent=2)
    stream.write("\n")
print(json.dumps({k: v for k, v in output.items() if k not in {"retainedFiles", "copiedCoordinatorRuns"}}, indent=2))
