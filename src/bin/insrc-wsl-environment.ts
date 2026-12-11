/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { createPublicKey } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslBootstrapPolicy, wslBootstrapAdmissionPolicy, wslBootstrapDigest, wslBootstrapPaths,
 wslBootstrapEnvironmentInput, wslBootstrapRequire } from '../shared/wsl-bootstrap-policy.js';
import { decodeWslBootstrapRequest, WslBootstrapHostChannel, wslBootstrapRecord } from '../shared/wsl-bootstrap-protocol.js';
import { measureWslBootstrapTree, verifyWslBootstrapArtifact } from '../shared/wsl-bootstrap-assets.js';
import { openWslBootstrapFloors } from '../shared/wsl-bootstrap-floors.js';
import { WslAdmissionError, WslAdmissionVerifier } from '../shared/wsl-runtime-admission.js';
import type { WslAdmissionRequest } from '../shared/wsl-runtime-admission.js';
import { decodeWslHostProbeData, WslHostObservationProbe } from '../shared/wsl-host-observation.js';
import type { WslHostProbeData } from '../shared/wsl-host-observation.js';
import { fingerprintWslEnvironmentV1, fingerprintWslTreeV1 } from '../shared/wsl-evidence.js';
import { WslHostProfileStore } from '../shared/wsl-host-profiles.js';
import { WslLinuxAnchorStore } from '../shared/wsl-enrollment.js';
import { createWslEnroller, WslEnrollmentTransactionError } from '../shared/wsl-enrollment-coordinator.js';
import type { WslEnrollmentFilesystemScope } from '../shared/wsl-enrollment-files.js';
import { parseWslJson } from '../shared/wsl-codec.js';

declare const __INSRC_WSL_BOOTSTRAP_POLICY__: string;
let stage = 'entry';
let diagnosticCount = 0;
function progress(value: string): void { stage = value; if (diagnosticCount++ < 16) process.stderr.write('insrc S1 owner stage: ' + stage + ' ' + Math.round(process.uptime() * 1000) + 'ms\n'); }

/** This entry is bundled only by the authenticated S1 packager. No direct
 * development/ambient-node mode, app imports or command dispatch is provided. */
async function main(): Promise<void> {
 wslBootstrapRequire(typeof __INSRC_WSL_BOOTSTRAP_POLICY__ === 'string'
  && process.platform === 'linux' && process.arch === 'x64' && process.versions.node === '22.22.1'
  && process.versions.modules === '127' && process.argv.length === 2 && process.execArgv.length === 0
  && !process.env['NODE_OPTIONS'] && !process.env['NODE_PATH']);
 const policy = decodeWslBootstrapPolicy(parseWslJson(__INSRC_WSL_BOOTSTRAP_POLICY__));
 const payload = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
 wslBootstrapRequire(realpathSync(payload) === payload && process.argv[1] === join(payload, 'out/bin/insrc-wsl-environment.js'));
 const channel = new WslBootstrapHostChannel(process.stdin, process.stdout);
 const startup = wslBootstrapRecord(await channel.next(), ['version', 'domain', 'request', 'artifact', 'runtimeInventoryDigest']);
 wslBootstrapRequire(startup['version'] === 1 && startup['domain'] === 'wsl-s1-linux-launch-v1'
  && typeof startup['runtimeInventoryDigest'] === 'string' && /^[a-f0-9]{64}$/.test(startup['runtimeInventoryDigest']));
 const request = decodeWslBootstrapRequest(canonicalJson(startup['request'], 65536)), intent = request.intent;
 const paths = wslBootstrapPaths(intent), context = { kind: 'selection' as const, selection: intent.selection };
 wslBootstrapRequire(realpathSync(process.execPath) === join(paths.runtime, 'bin/node'));
 let artifact = verifyWslBootstrapArtifact(startup['artifact'], policy, intent.bootstrapArtifactDigest);
 wslBootstrapRequire(payload === join(paths.cache, 'objects', artifact.files['wsl-linux-bootstrap.tar.gz']!.digest));
 const checkPayload = (): void => {
  wslBootstrapRequire(canonicalJson(measureWslBootstrapTree(payload), 65536) === canonicalJson(artifact.manifest, 65536)
   && readFileSync(join(payload, 'bootstrap-policy.v1.json'), 'utf8') === canonicalJson(policy));
 };
 checkPayload();
 progress('payload-checked');
 // Import only the measured external module: bundling its import.meta.url would
 // change the public runtime-policy path and its verification semantics.
 const runtimeModule: unknown = await import(pathToFileURL(join(payload, 'scripts/node-runtime-store.mjs')).href);
 wslBootstrapRequire(runtimeModule && typeof (runtimeModule as { runtimeInventory?: unknown }).runtimeInventory === 'function');
 const runtimeInventory = (runtimeModule as { runtimeInventory(root: string): string }).runtimeInventory;
 const verifyActual = async (): Promise<void> => {
  const current = verifyWslBootstrapArtifact(await channel.call('artifact'), policy, intent.bootstrapArtifactDigest);
  wslBootstrapRequire(current.inventoryDigest === artifact.inventoryDigest); artifact = current; checkPayload();
  wslBootstrapRequire(wslBootstrapDigest(runtimeInventory(paths.runtime)) === startup['runtimeInventoryDigest']);
 };
 await verifyActual();
 progress('runtime-checked');
 const expected = { profile: policy.linuxProfile, roots: paths.roots };
 const port = { observe: async () => canonicalJson(await channel.call('observe'), 65536) };
 let observed = decodeWslHostProbeData(await port.observe(), context, expected);
 progress('observed');
 const scope = (): WslEnrollmentFilesystemScope => {
  const home = observed.linux, root = home.roots.find(r => r.role === 'fixture')!;
  return { home: home.home, uid: home.uid, user: home.user, bootId: home.bootId,
   device: root.device, mountId: root.mountId, filesystemUuid: root.filesystemUuid };
 };
 const environment = (value: WslHostProbeData) => wslBootstrapEnvironmentInput(policy, intent.selection, value);
 const floors = await openWslBootstrapFloors(paths.cache, scope(), policy.lane,
  wslBootstrapDigest(Buffer.from(policy.rootPublicKey, 'base64')));
 let value: unknown, phase: 'completed' | 'unavailable' = 'completed';
 progress('floors-pinned');
 try {
  const verifier = new WslAdmissionVerifier({ lane: policy.lane,
   rootKey: createPublicKey({ key: Buffer.from(policy.rootPublicKey, 'base64'), format: 'der', type: 'spki' }), floors: floors.store,
   readCurrentTrust: async () => canonicalJson(await channel.call('trust'), 65536),
   observeCurrent: async () => {
    floors.recheck(); observed = decodeWslHostProbeData(await port.observe(), context, expected);
    return { context, environment: environment(observed), anchor: null };
   },
   verifyInstallerArtifact: async digest => { wslBootstrapRequire(digest === intent.bootstrapArtifactDigest); floors.recheck(); await verifyActual(); },
   verifyApplicationArtifact: async () => { throw new Error('S1 bootstrap has no application owner'); }, now: Date.now,
  });
  const admission = (operation: 'observe' | 'enroll' | 'status'): WslAdmissionRequest => ({ role: 'installer', operation, context,
   policy: wslBootstrapAdmissionPolicy(policy), envelope: request.envelope, bootstrapArtifactDigest: intent.bootstrapArtifactDigest });
  const authorize = async (signal?: AbortSignal): Promise<void> => {
   signal?.throwIfAborted(); floors.recheck(); await verifier.verify(admission(request.operation === 'enroll' ? 'enroll' : request.operation === 'verify' ? 'status' : 'observe'));
   floors.recheck(); signal?.throwIfAborted();
  };
  await authorize();
  progress('admitted');
  if (request.operation === 'enroll') {
   const host = new WslHostProfileStore({ profile: async (_op, wire) => canonicalJson(await channel.call('profile', parseWslJson(wire)), 65536) }, intent.selection.windowsOwnerSid);
   const linux = new WslLinuxAnchorStore({ authorize: async (current, signal) => {
    wslBootstrapRequire(canonicalJson(current) === canonicalJson(intent)); await authorize(signal);
    return { ...scope(), namespaceRoot: paths.roots.state, bootstrapArtifactDigest: intent.bootstrapArtifactDigest,
     purpose: intent.installationPurpose, qualification: intent.installationPurpose === 'qualification'
      ? { harnessFingerprint: fingerprintWslTreeV1(artifact.manifest).fingerprint,
       fixtureNamespaceDigest: wslBootstrapDigest(canonicalJson({ version: 1, domain: 'wsl-s1-bootstrap-fixture-v1', roots: paths.roots })) } : null };
   } });
   value = await createWslEnroller({ host, linux, authorize: async (_intent, signal) => authorize(signal) })(intent, new AbortController().signal);
  } else if (request.operation === 'observe') {
   value = await new WslHostObservationProbe(verifier, port, expected).run(admission('observe'), 'cold');
  } else if (request.operation === 'verify') {
   await verifyActual(); value = { version: 1, domain: 'wsl-s1-bootstrap-verification-v1', bootstrapArtifactDigest: intent.bootstrapArtifactDigest,
    inventoryDigest: artifact.inventoryDigest, payloadFingerprint: fingerprintWslTreeV1(artifact.manifest).fingerprint,
    runtimeInventoryDigest: startup['runtimeInventoryDigest'] };
  } else {
   // Bootstrap checks cannot claim the final application/native qualification
   // subject or sign a grant. T10/T11/T16/T17 supply that separate evidence.
   value = { version: 1, domain: 'wsl-s1-bootstrap-checks-v1', scope: 'bootstrap-only',
    bootstrapArtifactDigest: intent.bootstrapArtifactDigest, inventoryDigest: artifact.inventoryDigest,
    environmentFingerprint: fingerprintWslEnvironmentV1(environment(observed)).fingerprint,
    applicationQualification: 'unavailable', nativeQualification: 'unavailable' };
  }
  await authorize();
 } catch (error) {
  const reason = error instanceof WslAdmissionError ? 'admission-' + error.reason
   : error instanceof WslEnrollmentTransactionError ? 'enrollment-' + error.stage : 'bootstrap-operation-unavailable';
  phase = 'unavailable'; value = { reason, recovery: 'retain-and-inspect' };
 } finally { floors.close(); }
 await channel.finish({ version: 1, domain: 'wsl-s1-result-v1', operation: request.operation, enrollmentId: intent.enrollmentId,
  profileId: intent.selection.profileId, phase, actorsClosed: false, value });
 // No app handles or peers are opened. End the owned stream after its writes;
 // Python waits for actual Node exit and native Windows waits for both owners.
 process.stdin.destroy();
}
main().catch(() => { process.stderr.write('insrc fixed S1 environment tool unavailable at ' + stage + '\n'); process.exitCode = 2; process.stdin.destroy(); });
