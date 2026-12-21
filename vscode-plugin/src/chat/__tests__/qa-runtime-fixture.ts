/** Owned full-artifact/version fixture, never native vendor qualification. */
import { mkdir, writeFile, readFile, rm, copyFile, symlink, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { qaRuntimeArtifactHash, createQaRuntimePreparer } from '../qa-runtime-preparation.js';
import type { QaRuntimeSpec } from '../qa-runtime-preparation.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { qaNativeTemp } from './qa-native-temp.js';
export async function qaRuntimeFixture(retainEvidence = false) {
  const root = qaNativeTemp('runtime-probe-'), pkg = join(root, 'package'), actualNode = join(root, 'node'), alias = join(root, 'fixture-cli'), launcher = join(root, 'launcher.mjs'), runs = join(root, 'runs');
  await mkdir(pkg, { mode: 0o700 }); await copyFile(process.execPath, actualNode); await chmod(actualNode, 0o755);
  await writeFile(join(pkg, 'library.js'), 'export const fixture = true;', { mode: 0o600 });
  await writeFile(join(pkg, 'large-data'), Buffer.alloc(8 * 1024 * 1024, 42), { mode: 0o600 });
  // An actual owned Node child, not a provider/authentication qualification.
  // Its native PID is observed after close; no invented process identity.
  const script = `import fs from 'node:fs'; import {randomUUID} from 'node:crypto'; if(process.argv.includes('--version')) {fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({pid:process.pid,ppid:process.ppid})+'\\n');setTimeout(()=>process.stdout.write('fixture-cli 1\\n'),120);}else{process.stdin.resume();process.stdin.on('data',()=>{});process.stdin.on('end',()=>process.stdout.write(JSON.stringify({type:'thread.started',thread_id:randomUUID()})+'\\n'+JSON.stringify({type:'turn.completed'})+'\\n'));}`;
  await writeFile(launcher, script, { mode: 0o600 }); await symlink(launcher, alias);
  const intent: QaProducerIntent = { provider: 'codex', cwd: root, permissionMode: 'manual', runConfig: { model: 'fixture', effort: 'high' } };
  const spec: QaRuntimeSpec = { tuple: { provider: intent.provider, binaryPath: launcher, version: 'fixture-cli 1',
    artifactHashes: { launcher: await qaRuntimeArtifactHash(alias, 'file'), executable: await qaRuntimeArtifactHash(actualNode, 'file'), 'interpreted-package': await qaRuntimeArtifactHash(pkg, 'tree') },
    runConfig: intent.runConfig, permissionMode: intent.permissionMode },
    artifacts: { launcher: { path: alias, kind: 'file' }, executable: { path: actualNode, kind: 'file' }, 'interpreted-package': { path: pkg, kind: 'tree' } },
    commandArtifact: 'executable', argsPrefix: [launcher] };
  const preparer = createQaRuntimePreparer();
  const count = async () => { try { return (await readFile(runs, 'utf8')).trim().split('\n').filter(Boolean).length; } catch { return 0; } };
  return { root, pkg, launcher, alias, actualNode, runs, script, intent, spec, preparer, count,
    async close() { preparer.dispose(); await preparer.settled(); if (!retainEvidence) await rm(root, { recursive: true, force: true }); } };
}
