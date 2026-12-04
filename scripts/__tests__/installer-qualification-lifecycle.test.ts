import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lifecycleQualificationArgs, lifecycleQualificationScenarioIds, planLifecycleQualification } from '../installer-qualification-lifecycle.mjs';

const mac = { platform: 'darwin', processArchitecture: 'arm64', translation: 'native' };
const linux = { ...mac, platform: 'linux' };
const windows = { ...mac, platform: 'win32' };

test('lifecycle-exact-exit-and-target-immediate-eligibility', () => {
  const [macNative, macStore, macRefusal] = planLifecycleQualification(mac, 'bundle', ['native-immediate-exit', 'native-immediate-store-reopen', 'linux-immediate-refusal']);
  assert.equal(macNative?.status, 'selected');
  assert.equal(macStore?.status, 'selected');
  assert.equal(macRefusal?.status, 'unavailable');
  const [linuxNative, linuxStore, linuxRefusal] = planLifecycleQualification(linux, 'bundle', ['native-immediate-exit', 'native-immediate-store-reopen', 'linux-immediate-refusal']);
  assert.equal(linuxNative?.status, 'unavailable');
  assert.equal(linuxStore?.status, 'unavailable');
  assert.equal(linuxRefusal?.status, 'selected');
  assert.equal(linuxRefusal?.cases[0]?.title, 'Linux immediate shutdown refusal preserves the graceful owner until exact exit');
  assert.throws(() => lifecycleQualificationArgs([linuxNative!]), /No runnable/);
  assert.ok(planLifecycleQualification(windows, 'dev').every(row => row.status === 'deferred' && row.cases.length === 0));
  assert.ok(planLifecycleQualification({ ...mac, translation: 'translated' }, 'bundle').every(row => row.status === 'unavailable'));
});

test('migration-retry-and-ordered-hook-receipt', () => {
  for (const mode of ['bundle', 'dev']) {
    const [row] = planLifecycleQualification(mac, mode, ['migration-retry']);
    assert.equal(row?.mode, mode);
    assert.ok(row?.cases.some(({ title }) => title === `Installed ${mode} predecessor upgrades and explicitly retries with representative state`));
    assert.ok(row?.cases.some(({ title }) => title.includes('never repeats a validated prefix')));
    assert.ok(row?.cases.some(({ title }) => title.includes('Repeated migration retries preserve the validated hook prefix')));
    assert.ok(row?.cases.some(({ title }) => title.includes('Atomic journal replacement')));
  }
});

test('bundle-and-dev-private-runtime-and-exact-upgrade', () => {
  for (const mode of ['bundle', 'dev']) {
    const [row] = planLifecycleQualification(linux, mode, ['install-upgrade-private-node']);
    assert.equal(row?.status, 'selected');
    const [pattern, ...files] = lifecycleQualificationArgs([row!]);
    const selection = new RegExp(pattern!.split('=', 2)[1]!);
    assert.ok(selection.test(`Installed ${mode} predecessor upgrades and explicitly retries with representative state`));
    const alternate = mode === 'bundle' ? 'dev' : 'bundle';
    assert.equal(selection.test(`Installed ${alternate} predecessor upgrades and explicitly retries with representative state`), false);
    assert.ok(selection.test('private-runtime-provenance-rejects-path-node-and-wrong-target'));
    assert.ok(files.some(file => file.endsWith(mode === 'dev' ? '/installed-dev.test.ts' : '/dev-manager.test.ts')));
  }
});

test('live-lifecycle-restart-migration-and-dependency-faults', () => {
  assert.throws(() => planLifecycleQualification(mac, 'both'), /one lifecycle/);
  assert.throws(() => planLifecycleQualification(mac, 'bundle', ['unknown']), /Unknown lifecycle/);
  assert.throws(() => planLifecycleQualification(mac, 'dev', ['migration-retry', 'migration-retry']), /distinct/);
  for (const target of [mac, linux]) {
    for (const mode of ['bundle', 'dev']) {
      const rows = planLifecycleQualification(target, mode);
      assert.deepEqual(rows.map(row => row.id), lifecycleQualificationScenarioIds);
      const [pattern, ...files] = lifecycleQualificationArgs(rows);
      assert.equal(new Set(files).size, files.length);
      const prefix = '--test-name-pattern=';
      const selected = new RegExp(pattern!.slice(prefix.length));
      for (const { file, title, parent } of rows.flatMap(row => row.cases)) {
        assert.ok(files.includes(file));
        const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
        assert.ok(source.includes(`'${title}'`), `${file} declares ${title}`);
        assert.ok(selected.test(parent ?? title));
        assert.equal(selected.test(`${parent ?? title}: unrelated case`), false);
      }
    }
  }
});
