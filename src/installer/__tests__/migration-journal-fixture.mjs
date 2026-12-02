import assert from 'node:assert/strict';
import { DaemonDataLease } from '../../../out/installer/daemon-data-lease.js';
import { initialMigrationJournal, readMigrationJournal, resumedMigrationJournal, writeMigrationJournal } from '../../../out/installer/migration-journal.js';

const { scope, previous, scenario } = JSON.parse(process.argv[2]);
const lease = DaemonDataLease.acquire(scope.location);

if (scenario === 'resume') {
  const resumed = resumedMigrationJournal(scope, previous);
  assert.throws(() => writeMigrationJournal(scope, lease, resumed), { code: 'lifecycle-evidence-invalid' });
  assert.throws(() => writeMigrationJournal(scope, lease, { ...resumed, hooks: initialMigrationJournal(scope).hooks }, previous));
  const actual = writeMigrationJournal(scope, lease, resumed, previous);
  assert.deepEqual(actual.hooks.map(hook => [hook.stage, hook.runStarted, hook.testPassed]),
    [['passed', true, true], ['check', true, false]]);
  assert.deepEqual(readMigrationJournal(scope), actual);
  const staleScope = { ...scope, admission: previous.admission };
  assert.throws(() => writeMigrationJournal(staleScope, lease, previous, previous), { code: 'lifecycle-evidence-invalid' });
} else {
  let journal = writeMigrationJournal(scope, lease, initialMigrationJournal(scope));
  function next(index, stage, runStarted, testPassed = false) {
    const hooks = journal.hooks.map((hook, position) => position === index ? { ...hook, stage, runStarted, testPassed } : hook);
    return { ...journal, revision: journal.revision + 1, hooks };
  }
  function advance(index, stage, runStarted, testPassed = false) {
    journal = writeMigrationJournal(scope, lease, next(index, stage, runStarted, testPassed), journal);
  }
  if (scenario === 'interrupt') {
    advance(0, 'check', false);
    advance(0, 'run', true);
    advance(0, 'test', true);
    advance(0, 'passed', true, true);
    advance(1, 'check', false);
    const started = next(1, 'run', true);
    assert.throws(() => writeMigrationJournal(scope, lease, started, journal, point => {
      if (point === 'file-flushed') throw new Error('before replacement');
    }), /before replacement/);
    assert.deepEqual(readMigrationJournal(scope), journal);
    assert.throws(() => writeMigrationJournal(scope, lease, started, journal, point => {
      if (point === 'replaced') throw new Error('after replacement');
    }), /after replacement/);
    assert.deepEqual(readMigrationJournal(scope), started);
    assert.throws(() => writeMigrationJournal(scope, lease, started, journal));
  }
}
