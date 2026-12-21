"""Retain the disposal fix qualification honestly, including its failed budget."""
import hashlib
import json
import re
import shutil
from datetime import datetime
from pathlib import Path

ROOT = Path.cwd()
EPIC = ROOT / 'docs/epics/present-structured-q-chat-E20261206dd79c329'
HERE = Path(__file__).resolve().parent
T26 = HERE.parent
RUN = '4442999a-d40d-4257-be56-f27b42696e2b'

def read(p):
    return json.loads(Path(p).read_text())

def digest(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def retain(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        assert destination.read_bytes() == source.read_bytes(), destination
    else:
        shutil.copyfile(source, destination)
    return str(destination.relative_to(ROOT))

frozen = read(T26 / ('run-' + RUN) / 'frozen.json')
qualification = read(T26 / ('run-' + RUN) / 'qualification.json')
workspace = Path(frozen['workspace'])
report = read(workspace / 'results.json')
assert qualification['result'] == 'fail'
assert qualification['cleanup']['confirmedClosed']
assert report['incomplete'] is False and report['effectiveConcurrency'] == 1
assert report['liveTests'] == '1'
assert sorted(report['selectedFiles']) == frozen['files']
for p, expected in frozen['sourceManifest'].items():
    assert digest(ROOT / p) == expected, p
for binding in frozen['approvedArtifacts']:
    lifecycle = read(ROOT / '.insrc/artifacts' / (binding['id'] + '.json'))['meta']['lifecycle']
    assert lifecycle['revision']['number'] == binding['revision']
    assert lifecycle['revision']['contentHash'] == binding['contentHash']
    assert lifecycle['approval'] == binding['approval']

totals = dict.fromkeys(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'], 0)
current = {r['file']: r for r in report['results']}
failed = []
for result in report['results']:
    assert not result['timedOut'] and not result['coverageIncomplete'], result['file']
    for key in totals:
        totals[key] += result['coverage']['counts'][key]
    if result['code'] != 0:
        failed.append(result['file'])
assert failed == ['vscode-plugin/src/chat/__tests__/qa-recovery-performance.test.ts']
assert totals == {'tests': 1491, 'pass': 1490, 'fail': 1, 'cancelled': 0, 'skipped': 0, 'todo': 0}

coverage = []
for name, old in [(f's{n}', read(EPIC / f'S00{n}/evidence/qualification.json')) for n in [1, 2, 3]] + [('prior-s4', read(T26 / 'run-2e017c7e-b5de-41a8-ba83-9a614ac7f729/qualification.json'))]:
    identities = set()
    for prior in old['report']['results']:
        old_log = ROOT / prior['log']
        assert digest(old_log) == old['testLogSha256'][prior['log']]
        now = current[prior['file']]
        before = set(re.findall(r'^# Subtest: (.*)$', old_log.read_text(), re.M))
        after = set(re.findall(r'^# Subtest: (.*)$', (ROOT / now['log']).read_text(), re.M))
        assert before <= after, (prior['file'], before - after)
        assert now['coverage']['counts']['tests'] >= prior['coverage']['counts']['tests']
        identities.update((prior['file'], title) for title in before)
    coverage.append(dict(story=name, runId=old['runId'], files=len(old['report']['results']), retainedTopLevelIdentities=len(identities), missing=[], countReductions=[]))

mapped = 0
for story in [1, 2, 3, 4]:
    record = read(ROOT / f'.insrc/artifacts/TESTS-dd79c32976299859-s{story}.json')
    for task in record['body']['tasks']:
        if story == 4 and int(task['taskId'][1:]) > 25:
            continue
        for test in task['tests']:
            for case in test.get('cases', []):
                text = (ROOT / current[case['file']]['log']).read_text()
                assert '# Subtest: ' + case['title'].replace('\\', '\\\\').replace('#', '\\#') + '\n' in text
                mapped += 1
assert mapped == 126

native = []
for provider, task in [('claude', 21), ('codex', 22), ('vibe', 23)]:
    paths = sorted((T26 / ('run-' + RUN) / f'T{task}').rglob('*.json'))
    proofs = []
    for path in paths:
        d = read(path)
        if d.get('evidenceClass') != 'native':
            continue
        assert d['provider'] == provider and d['finishedAt']
        assert d['globalConfigMutation'] is False
        assert d['globalConfigBefore'] == d['globalConfigAfter']
        assert d['sources'] == d['sourcesAfter']
        for source, expected in d['sources'].items():
            assert digest(ROOT / source) == expected, source
        for artifact in d['binary']['artifacts']:
            assert digest(Path(artifact['path'])) == artifact['sha256']
        assert len(d['processes']) == len(d['finalProcesses'])
        assert all(p['state'] == 'departed' for p in d['finalProcesses'])
        if path.stem in ['submitted', 'rejected', 'cancelled']:
            assert d['status'] == 'complete' and d['nativeReceipts']
            assert all(r['terminalOk'] is True for r in d['requests'])
        proofs.append(dict(path=str(path.relative_to(ROOT)), status=d['status'], launches=len(d['processes']), closures=len(d['finalProcesses']), blockedReason=d.get('blockedReason')))
    assert len(proofs) == 8
    native.append(dict(provider=provider, launches=sum(x['launches'] for x in proofs), closures=sum(x['closures'] for x in proofs), proofs=proofs))

retained = []
build = read(T26 / 'builds.json')
retained.append(retain(T26 / 'builds.json', HERE / ('builds-' + build['runId'] + '.json')))
runs = [RUN, '36d1252f-f6df-4662-8b72-7e1a0e99cf2f', '9e44027c-18bb-4a86-8a49-82fc77bdf3bb', 'e2606143-ed55-40db-91e4-c94ca4b17b43', '1d85442f-04c7-41f1-b04b-cc2fd24b7198', build['runId']]
for run in runs:
    source = ROOT / '.insrc/tmp/test-harness/runs' / run
    assert read(source / 'cleanup.json')['confirmedClosed'], run
    for p in sorted(source.iterdir()):
        if p.is_file() and (p.suffix == '.log' or p.name in ['prepared.json', 'results.json', 'cleanup.json', 'child-results.jsonl', 'qa-bundle-probe.json']):
            retained.append(retain(p, HERE / 'coordinator-runs' / run / p.name))
for stage in build['stages']:
    assert stage['code'] == 0
    path = Path(stage['log'])
    retained.append(retain(path, HERE / 'extension-build' / path.name))

start = datetime.fromisoformat(frozen['startedAt'].replace('Z', '+00:00')).timestamp()
finish = datetime.fromisoformat(qualification['finishedAt'].replace('Z', '+00:00')).timestamp()
closures = []
for p in sorted((ROOT / '.insrc/tmp/qa-native').rglob('closure.json')):
    if start <= p.stat().st_mtime <= finish:
        d = read(p)
        assert d['waitpidECHILD'] is True
        retained.append(retain(p, HERE / 'namespace-window' / p.parent.name / p.name))
        closures.append(dict(path=str(p.relative_to(ROOT)), rootExitCode=d['rootExitCode'], waitpidECHILD=True))
assert len(closures) == 20
assert sum(c['rootExitCode'] != 0 for c in closures) == 1

extras = []
for task in [22, 23]:
    for p in (EPIC / f'S004/evidence/T{task}').glob('*.json'):
        if start <= p.stat().st_mtime <= finish:
            extras.append(str(p.relative_to(ROOT)))

performance = list((T26 / ('run-' + RUN) / 'T24').rglob('healthy.json'))
assert len(performance) == 1
perf = read(performance[0])
assert perf['result'] == 'fail' and not perf['diagnosticProfile']
audit = dict(result='fail', fixRegressionResult='pass', runId=RUN, totals=totals, failedFiles=failed, frozenSourceFiles=len(frozen['sourceManifest']), approvedBindings=len(frozen['approvedArtifacts']), predecessorCoverage=coverage, mappedTaskCasesRetained=mapped, native=native, performance=dict(path=str(performance[0].relative_to(ROOT)), p95Ms=perf['p95Ms'], limitMs=500), coordinatorCleanup=qualification['cleanup'], namespaceWindow=dict(note='Reports created during this single serial coordinator window; time association is not an additional process-identity proof. Root failure is retained performance assertion.', reports=closures), externalProbeFiles=extras, retainedFiles=retained, policy='Full run failed; no rerun or old passing measurement substitutes for it. Targeted tests prove the disposal fix, not complete S004 qualification.')
(HERE / 'audit.json').write_text(json.dumps(audit, indent=2) + '\n')
print(json.dumps({k: audit[k] for k in ['result', 'fixRegressionResult', 'totals', 'frozenSourceFiles', 'approvedBindings', 'externalProbeFiles', 'performance']}, indent=2))
