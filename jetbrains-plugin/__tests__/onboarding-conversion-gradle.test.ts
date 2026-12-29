/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Story e1bfe4a4 s4/t8: runs the JetBrains OnboardingLifecycleTest suite (the
// conversion notice after registration: Convert runs repo.convert preview then
// apply; a failed report shows its failures) through Gradle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('JetBrains onboarding shows the conversion status after registration (Gradle OnboardingLifecycleTest)', { timeout: 600000 }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'insrc-onboarding-conversion-gradle-'));
  const name = 'ai.insors.insrc.jetbrains.onboarding.OnboardingLifecycleTest';
  const dialog = 'ai.insors.insrc.jetbrains.actions.ShowOrRegisterRepoActionTest';
  const init = join(scratch, 'onboarding-conversion.gradle');
  writeFileSync(init, `gradle.beforeProject { project ->
 project.layout.buildDirectory.set(new File('${scratch}/build'))
 project.plugins.withId('org.jetbrains.kotlin.jvm') {
  project.kotlin.sourceSets.getByName('test').kotlin.setIncludes(['${name.replaceAll('.', '/')}.kt', '${dialog.replaceAll('.', '/')}.kt'])
 }
}`);
  const plugin = fileURLToPath(new URL('../', import.meta.url));
  const version = readFileSync(join(plugin, 'gradle/wrapper/gradle-wrapper.properties'), 'utf8').match(/gradle-([0-9.]+)-/)?.[1];
  const platform = readFileSync(join(plugin, 'gradle.properties'), 'utf8').match(/^platformVersion\s*=\s*(.+)$/m)?.[1]?.trim();
  const transforms = join(homedir(), '.gradle/caches', version ?? '', 'transforms');
  const cached = existsSync(transforms)
    ? readdirSync(transforms).map((id) => join(transforms, id, 'transformed', `ideaIC-${platform}`, 'jbr')).find((path) => existsSync(join(path, 'bin/java')))
    : undefined;
  const result = spawnSync('./gradlew', ['-I', init, '--no-configuration-cache', 'test', '--offline', '--tests', name, '--tests', dialog, '--console=plain'], {
    cwd: plugin,
    env: { ...process.env, ...(cached ? { JAVA_HOME: cached } : {}) },
    encoding: 'utf8',
    timeout: 590000,
    maxBuffer: 8 * 1024 * 1024,
  });
  writeFileSync(join(scratch, 'output.log'), `${result.stdout}\n${result.stderr}`);
  assert.equal(result.status, 0, `Kotlin OnboardingLifecycleTest failed; evidence ${scratch}/output.log:\n${result.stdout}\n${result.stderr}`);
  const xml = readFileSync(join(scratch, 'build/test-results/test', `TEST-${name}.xml`), 'utf8');
  assert.match(xml, /testcase name="offeredConversion_showsConvertNotice_convertCallsPreviewThenApply\(\)"/);
  assert.match(xml, /testcase name="offeredConversion_previewProblems_skipApply_andApplyFailures_areShown\(\)"/);
  assert.match(xml, /testcase name="failedConversion_showsFailures_noConvertNotice\(\)"/);
  assert.match(xml, /testcase name="currentOrMissingConversion_showsNothingMore\(\)"/);
  assert.match(xml, /testcase name="conversionReporter_aloneOffersConvert_andConvertCallsPreviewThenApply\(\)"/);
  const dialogXml = readFileSync(join(scratch, 'build/test-results/test', `TEST-${dialog}.xml`), 'utf8');
  assert.match(dialogXml, /testcase name="RegisterRepoDialog offers the conversion after a successful registration\(\)"/);
  assert.doesNotMatch(dialogXml, /<failure|<error|<skipped/);
  assert.doesNotMatch(xml, /<failure|<error|<skipped/);
});
