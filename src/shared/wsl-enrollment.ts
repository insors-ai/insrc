/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import type { WslSelectionV1, WslBindingV1 } from './wsl-environment.js';
import { wslHostPendingDigest } from './wsl-host-profiles.js';
import type { WslHostProfilePendingV1 } from './wsl-host-profiles.js';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslV1, parseWslJson } from './wsl-codec.js';
import { WslEnrollmentFiles, WslEnrollmentStorageError, currentEnrollmentUser, enrollmentPath, prepareEnrollmentKernelLock, refuseEnrollment } from './wsl-enrollment-files.js';
import type { WslEnrollmentFilesystemScope, WslEnrollmentFilesystemEvent } from './wsl-enrollment-files.js';

/** Intent is not a reservation or installed binding. S1/t8 implements enrollment. */
export interface WslEnrollmentIntentV1 {
 readonly version: 1;
 readonly enrollmentId: string;
 readonly selection: WslSelectionV1;
 readonly bootstrapArtifactDigest: string;
 readonly installationPurpose: 'qualification' | 'production';
}

/** Trusted authenticated bootstrap owner, not request data or an environment
 * override. T8/T9 compose real installer admission and fresh observations here. */
export interface WslLinuxEnrollmentOwner {
 readonly authorize: (intent: WslEnrollmentIntentV1,signal?: AbortSignal) => Promise<WslLinuxEnrollmentScope>;
}
export interface WslLinuxEnrollmentScope extends WslEnrollmentFilesystemScope {
 readonly namespaceRoot: string;
 readonly bootstrapArtifactDigest: string;
 readonly purpose: 'qualification' | 'production';
 readonly qualification: { readonly harnessFingerprint: string; readonly fixtureNamespaceDigest: string } | null;
}
interface AnchorIdentity { readonly filesystemUuid: string; readonly inode: string }
export interface WslLinuxReservationRecordV1 {
 readonly version: 1; readonly domain: 'wsl-linux-enrollment-operation-v1';
 readonly intent: WslEnrollmentIntentV1; readonly intentDigest: string;
 readonly hostPendingDigest: string;
 readonly targetInstallationId: string | null;
 readonly installationId: string; readonly stateRoot: string;
 readonly phase: 'prepared' | 'reserved'; readonly anchorIdentity: AnchorIdentity | null;
}
export type WslLinuxEnrollmentInspection =
 | { readonly phase: 'not-recorded'; readonly enrollmentId: string }
 | { readonly phase: 'prepared'; readonly recoveryRequired: true; readonly enrollmentId: string; readonly record: WslLinuxReservationRecordV1 }
 | { readonly phase: 'reserved'; readonly recoveryRequired: false; readonly enrollmentId: string; readonly record: WslLinuxReservationRecordV1 };
export type WslEnrollmentFaultPoint = 'namespace-created' | 'intent-published' | 'anchor-created' | 'anchor-flushed' | 'reserved-staged' | 'before-reserved-rename' | 'after-reserved-rename' | 'reserved-readback'
 | 'profile-commit-staged' | 'before-profile-commit-rename' | 'after-profile-commit-rename' | 'profile-commit-readback';
export interface WslLinuxProfileCommitV1 {
 readonly version: 1; readonly domain: 'wsl-linux-profile-commit-v1';
 readonly enrollmentId: string; readonly intentDigest: string; readonly hostPendingDigest: string;
 readonly expectedGeneration: number; readonly binding: WslBindingV1;
}
const profileKey = (s: WslSelectionV1) => s.windowsOwnerSid+'\0'+s.profileId;
export class WslLinuxEnrollmentError extends Error {
 constructor(readonly reason: WslEnrollmentStorageError['reason'], readonly enrollmentId: string, cause?: unknown) {
  super(`WSL Linux enrollment ${enrollmentId}: ${reason}`,{cause}); this.name='WslLinuxEnrollmentError';
 }
}
const uuid = (v: unknown): v is string => typeof v==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}(?![\s\S])/.test(v);
const digest = (v: unknown): v is string => typeof v==='string' && /^[a-f0-9]{64}(?![\s\S])/.test(v);
const equal = (a: unknown,b: unknown) => canonicalJson(a)===canonicalJson(b);
const hash = (v: unknown) => createHash('sha256').update('insrc.wsl.linux-enrollment-intent.v1\0').update(canonicalJson(v)).digest('hex');
function record(value: unknown,keys: readonly string[]): Record<string,unknown> {
 if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==keys.length || keys.some(k=>!Object.hasOwn(value,k))) return refuseEnrollment('recovery');
 return value as Record<string,unknown>;
}
/** Canonical digest also binds an explicit existing target; same UUID with a
 * different request can never silently join another installation. */
export function wslLinuxEnrollmentIntentDigest(intent: WslEnrollmentIntentV1,targetInstallationId: string | null = null): string {
 const checked=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(intent));
 if (targetInstallationId!==null&&!uuid(targetInstallationId)) return refuseEnrollment('context');
 return hash({intent:checked,targetInstallationId});
}
function physicalSelection(selection: WslSelectionV1): unknown {
 const {profileId:_profile,generation:_generation,...physical}=selection; return physical;
}

/** Only enrollment metadata is imported or created. Source journal V1, release
 * selection, application runtime, DB modules and daemon lifecycle are absent. */
export class WslLinuxAnchorStore {
 private readonly authorize: WslLinuxEnrollmentOwner['authorize'];
 constructor(owner: WslLinuxEnrollmentOwner, private readonly fault?: ((point: WslEnrollmentFaultPoint) => void) | undefined,private readonly filesystemFault?: ((point: WslEnrollmentFilesystemEvent) => void) | undefined) {
  this.authorize=owner.authorize.bind(owner);
 }
 private hit(point: WslEnrollmentFaultPoint): void { this.fault?.(point); }
 private scope(input: WslLinuxEnrollmentScope,intent: WslEnrollmentIntentV1): WslLinuxEnrollmentScope {
  const s=parseWslJson(canonicalJson(input)) as unknown as WslLinuxEnrollmentScope;
  record(s,['home','uid','user','bootId','device','mountId','filesystemUuid','namespaceRoot','bootstrapArtifactDigest','purpose','qualification']);
  currentEnrollmentUser(s); enrollmentPath(s.namespaceRoot);
  if (s.uid!==intent.selection.linuxUid || s.user!==intent.selection.linuxUser || s.home!==intent.selection.linuxHome
   || s.purpose!==intent.installationPurpose || s.bootstrapArtifactDigest!==intent.bootstrapArtifactDigest
   || !s.namespaceRoot.startsWith(s.home+'/') || !/^[0-9]{1,20}$/.test(s.device) || !/^[0-9]{1,20}$/.test(s.mountId)
   || typeof s.filesystemUuid!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?![\s\S])/.test(s.filesystemUuid)
   || s.filesystemUuid==='00000000-0000-0000-0000-000000000000') return refuseEnrollment('context');
  if (s.purpose==='production' ? s.namespaceRoot!==join(s.home,'.insrc') || s.qualification!==null : s.namespaceRoot===join(s.home,'.insrc') || s.qualification===null) return refuseEnrollment('context');
  if (s.qualification!==null) {
   record(s.qualification,['harnessFingerprint','fixtureNamespaceDigest']);
   if (!digest(s.qualification.harnessFingerprint)||!digest(s.qualification.fixtureNamespaceDigest)) return refuseEnrollment('context');
  }
  return s;
 }
 private header(s: WslLinuxEnrollmentScope): unknown {
  return {version:1,domain:'wsl-linux-enrollment-index-v1',namespaceRoot:s.namespaceRoot,uid:s.uid,user:s.user,home:s.home,purpose:s.purpose,qualification:s.qualification,filesystemUuid:s.filesystemUuid};
 }
 private initialize(files: WslEnrollmentFiles,s: WslLinuxEnrollmentScope,create: boolean): void {
  files.directory(dirname(s.namespaceRoot),false);
  let present=true;
  try { lstatSync(s.namespaceRoot); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; present=false; }
  if (!present&&create) {
   files.createDirectory(s.namespaceRoot); this.hit('namespace-created');
   files.writeNew(s.namespaceRoot,'enrollment.v1.json',this.header(s)); files.createLock(s.namespaceRoot);
   files.createDirectory(join(s.namespaceRoot,'operations')); files.createDirectory(join(s.namespaceRoot,'anchors')); files.sync(s.namespaceRoot);
  }
  files.directory(s.namespaceRoot);
  if (!equal(files.entries(s.namespaceRoot,4,'recovery').sort(),['anchors','enrollment.lock','enrollment.v1.json','operations'])
   || !equal(parseWslJson(files.read(s.namespaceRoot,'enrollment.v1.json')!),this.header(s))) return refuseEnrollment('recovery');
  files.directory(join(s.namespaceRoot,'operations')); files.directory(join(s.namespaceRoot,'anchors'));
 }
 private decode(input: string,s: WslLinuxEnrollmentScope): WslLinuxReservationRecordV1 {
  const v=record(parseWslJson(input),['version','domain','intent','intentDigest','hostPendingDigest','targetInstallationId','installationId','stateRoot','phase','anchorIdentity']);
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(v['intent']));
  if (v['version']!==1 || v['domain']!=='wsl-linux-enrollment-operation-v1' || !uuid(v['installationId'])
   || (v['targetInstallationId']!==null&&!uuid(v['targetInstallationId'])) || v['stateRoot']!==join(s.namespaceRoot,'anchors',v['installationId'])
   || intent.selection.linuxUid!==s.uid || intent.selection.linuxUser!==s.user || intent.selection.linuxHome!==s.home || intent.installationPurpose!==s.purpose
   || !['prepared','reserved'].includes(v['phase'] as string) || v['intentDigest']!==wslLinuxEnrollmentIntentDigest(intent,v['targetInstallationId'] as string|null)
   || v['hostPendingDigest']!==wslHostPendingDigest({expectedGeneration:intent.selection.generation-1,intent,
    binding:{...intent.selection,installationId:v['installationId'],stateRoot:v['stateRoot'] as string}})) return refuseEnrollment('recovery');
  if (v['phase']==='prepared' ? v['anchorIdentity']!==null : v['anchorIdentity']===null) return refuseEnrollment('recovery');
  if (v['anchorIdentity']!==null) { const id=record(v['anchorIdentity'],['filesystemUuid','inode']); if (id['filesystemUuid']!==s.filesystemUuid || typeof id['inode']!=='string'||!/^[0-9]{1,20}$/.test(id['inode'])) return refuseEnrollment('recovery'); }
  return parseWslJson(canonicalJson(v)) as unknown as WslLinuxReservationRecordV1;
 }
 private operations(files: WslEnrollmentFiles,s: WslLinuxEnrollmentScope): WslLinuxReservationRecordV1[] {
  const directory=join(s.namespaceRoot,'operations'), names=files.entries(directory,1024), records: WslLinuxReservationRecordV1[]=[];
  for (const name of names) {
   if (name.endsWith('.commit.json') || name.endsWith('.commit.next.json')) continue;
   if (name.endsWith('.next.json')) { if (!uuid(name.slice(0,-10))) return refuseEnrollment('recovery'); continue; }
   if (!name.endsWith('.json')||!uuid(name.slice(0,-5))) return refuseEnrollment('recovery');
   const value=this.decode(files.read(directory,name)!,s);
   if (name!==value.intent.enrollmentId+'.json') return refuseEnrollment('recovery'); records.push(value);
  }
  for (const name of names.filter(n=>n.endsWith('.next.json')&&!n.endsWith('.commit.next.json'))) {
   const id=name.slice(0,-10), original=records.find(r=>r.intent.enrollmentId===id);
   const staged=this.decode(files.read(directory,name)!,s);
   if (!original || original.phase!=='prepared' || staged.phase!=='reserved' || staged.intentDigest!==original.intentDigest
    || !equal({...staged,phase:'prepared',anchorIdentity:null},original)) return refuseEnrollment('recovery');
  }
  const anchors=files.entries(join(s.namespaceRoot,'anchors'),256);
  if (anchors.some(id=>!uuid(id)||!records.some(r=>r.installationId===id))) return refuseEnrollment('recovery');
  if (records.length>256) return refuseEnrollment('capacity'); return records;
 }
 private profileCommits(files: WslEnrollmentFiles,s: WslLinuxEnrollmentScope,operations: readonly WslLinuxReservationRecordV1[]): WslLinuxProfileCommitV1[] {
  const directory=join(s.namespaceRoot,'operations'),names=files.entries(directory,1024),commits: WslLinuxProfileCommitV1[]=[],stages: WslLinuxProfileCommitV1[]=[];
  for (const name of names.filter(n=>n.endsWith('.commit.json')||n.endsWith('.commit.next.json'))) {
   const staged=name.endsWith('.commit.next.json'),id=name.slice(0,staged?-17:-12);
   if (!uuid(id)) return refuseEnrollment('recovery');
   const op=operations.find(x=>x.intent.enrollmentId===id);
   if (!op||op.phase!=='reserved') return refuseEnrollment('recovery');
   const value=record(parseWslJson(files.read(directory,name)!),['version','domain','enrollmentId','intentDigest','hostPendingDigest','expectedGeneration','binding']);
   const binding=decodeWslV1('WslBindingV1',canonicalJson(value['binding']));
   const pending: WslHostProfilePendingV1={expectedGeneration:op.intent.selection.generation-1,intent:op.intent,binding};
   if (value['version']!==1 || value['domain']!=='wsl-linux-profile-commit-v1' || value['enrollmentId']!==id || value['intentDigest']!==op.intentDigest
    || value['expectedGeneration']!==pending.expectedGeneration || !equal(binding,{...op.intent.selection,installationId:op.installationId,stateRoot:op.stateRoot})
    || value['hostPendingDigest']!==wslHostPendingDigest(pending)) return refuseEnrollment('recovery');
   const checked=parseWslJson(canonicalJson(value)) as unknown as WslLinuxProfileCommitV1;
   (staged?stages:commits).push(checked);
  }
  const seen=new Set<string>();
  for (const commit of commits) {
   const key=profileKey(commit.binding)+'\0'+commit.binding.generation;
   if (seen.has(key)) return refuseEnrollment('recovery'); seen.add(key);
  }
  for (const staged of stages) {
   if (commits.some(c=>c.enrollmentId===staged.enrollmentId)
    || commits.some(c=>profileKey(c.binding)===profileKey(staged.binding)&&c.binding.generation>=staged.binding.generation)) return refuseEnrollment('recovery');
  }
  return commits;
 }
 private async inspectOriginal(input: WslEnrollmentIntentV1,target: string|null|undefined,signal?: AbortSignal): Promise<WslLinuxEnrollmentInspection> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input));
  return this.access(intent,false,async(files,s)=>{
   const operations=this.operations(files,s);this.profileCommits(files,s,operations);
   const value=operations.find(x=>x.intent.enrollmentId===intent.enrollmentId);
   if (!value) return {phase:'not-recorded',enrollmentId:intent.enrollmentId};
   if (!equal(value.intent,intent) || (target!==undefined&&value.intentDigest!==wslLinuxEnrollmentIntentDigest(intent,target))) return refuseEnrollment('context');
   if (value.phase==='reserved') {
    const creator=value.targetInstallationId===null?value:operations.find(x=>x.installationId===value.installationId&&x.targetInstallationId===null&&x.phase==='reserved');
    if (!creator) return refuseEnrollment('recovery'); this.anchor(files,value,s,creator);
   }
   return value.phase==='prepared' ? {phase:'prepared',recoveryRequired:true,enrollmentId:intent.enrollmentId,record:value}
    : {phase:'reserved',recoveryRequired:false,enrollmentId:intent.enrollmentId,record:value};
  },signal);
 }
 /** Read the original target as evidence; never guess it from a failed lookup. */
 lookup(input: WslEnrollmentIntentV1,signal?: AbortSignal): Promise<WslLinuxEnrollmentInspection> { return this.inspectOriginal(input,undefined,signal); }
 async inspectProfileCommit(input: WslEnrollmentIntentV1,signal?: AbortSignal): Promise<{readonly currentGeneration:number; readonly commit:WslLinuxProfileCommitV1|null}> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input));
  return this.access(intent,false,async(files,s)=>{
   const operations=this.operations(files,s),commits=this.profileCommits(files,s,operations);
   const operation=operations.find(x=>x.intent.enrollmentId===intent.enrollmentId);
   if (!operation||!equal(operation.intent,intent)) return refuseEnrollment('context');
   const matching=commits.filter(x=>profileKey(x.binding)===profileKey(intent.selection));
   return {currentGeneration:Math.max(0,...matching.map(x=>x.binding.generation)),commit:matching.find(x=>x.enrollmentId===intent.enrollmentId)??null};
  },signal);
 }
 async commitProfile(input: WslEnrollmentIntentV1,pending: WslHostProfilePendingV1,signal?: AbortSignal): Promise<WslLinuxProfileCommitV1> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input));
  const supplied=parseWslJson(canonicalJson(pending)) as unknown as WslHostProfilePendingV1;
  return this.access(intent,false,async(files,s,assertScope)=>{
   const operations=this.operations(files,s),commits=this.profileCommits(files,s,operations),op=operations.find(x=>x.intent.enrollmentId===intent.enrollmentId);
   if (!op||op.phase!=='reserved'||!equal(op.intent,intent)||!equal(supplied,{expectedGeneration:intent.selection.generation-1,intent,binding:{...intent.selection,installationId:op.installationId,stateRoot:op.stateRoot}})) return refuseEnrollment('context');
   const creator=op.targetInstallationId===null?op:operations.find(x=>x.installationId===op.installationId&&x.targetInstallationId===null&&x.phase==='reserved');
   if (!creator) return refuseEnrollment('recovery'); this.anchor(files,op,s,creator);
   const expected: WslLinuxProfileCommitV1={version:1,domain:'wsl-linux-profile-commit-v1',enrollmentId:intent.enrollmentId,intentDigest:op.intentDigest,
    hostPendingDigest:op.hostPendingDigest,expectedGeneration:supplied.expectedGeneration,binding:supplied.binding};
   const latest=Math.max(0,...commits.filter(x=>profileKey(x.binding)===profileKey(intent.selection)).map(x=>x.binding.generation));
   const existing=commits.find(x=>x.enrollmentId===intent.enrollmentId);
   if (existing) {if (!equal(existing,expected)||latest!==intent.selection.generation) return refuseEnrollment('context');return existing;}
   if (latest>supplied.expectedGeneration) return refuseEnrollment('context');
   const directory=join(s.namespaceRoot,'operations'),stage=intent.enrollmentId+'.commit.next.json',name=intent.enrollmentId+'.commit.json',old=files.read(directory,stage,true);
   canonicalJson(expected,65536); await assertScope();
   if (old===undefined) files.writeNew(directory,stage,expected);else if (!equal(parseWslJson(old),expected)) return refuseEnrollment('recovery');
   this.hit('profile-commit-staged');await assertScope();this.hit('before-profile-commit-rename');
   if (files.read(directory,name,true)!==undefined||!equal(parseWslJson(files.read(directory,stage)!),expected)) return refuseEnrollment('recovery');
   files.rename(directory,stage,name);this.hit('after-profile-commit-rename');
   const found=this.profileCommits(files,s,operations).find(x=>x.enrollmentId===intent.enrollmentId);
   if (!equal(found??null,expected)) return refuseEnrollment('recovery');this.hit('profile-commit-readback');return found!;
  },signal);
 }
 private marker(value: WslLinuxReservationRecordV1,s: WslLinuxEnrollmentScope): unknown {
  return {version:1,domain:'wsl-empty-installation-anchor-v1',installationId:value.installationId,creationEnrollmentId:value.intent.enrollmentId,
   intentDigest:value.intentDigest,hostPendingDigest:value.hostPendingDigest,purpose:value.intent.installationPurpose,context:physicalSelection(value.intent.selection),qualification:s.qualification,releasePins:[],selectedPayload:null};
 }
 private anchor(files: WslEnrollmentFiles,value: WslLinuxReservationRecordV1,s: WslLinuxEnrollmentScope,creator: WslLinuxReservationRecordV1 = value): AnchorIdentity {
  files.directory(value.stateRoot);
  // Before its first reservation acknowledgement an anchor must be empty apart
  // from our exact marker. Afterwards the application owner may populate it;
  // metadata inspection neither opens that data nor claims it is absent/valid.
  if (creator.phase==='prepared'&&!equal(files.entries(value.stateRoot,1,'recovery'),['anchor.v1.json'])) return refuseEnrollment('recovery');
  if (!equal(parseWslJson(files.read(value.stateRoot,'anchor.v1.json')!),this.marker(creator,s))) return refuseEnrollment('recovery');
  const identity=files.identity(value.stateRoot);
  if (creator.anchorIdentity!==null&&!equal(creator.anchorIdentity,identity)) return refuseEnrollment('recovery');
  files.sync(value.stateRoot); files.sync(join(s.namespaceRoot,'anchors')); return identity;
 }
 private async access<T>(input: WslEnrollmentIntentV1,create: boolean,work: (files: WslEnrollmentFiles,s: WslLinuxEnrollmentScope,assertScope: () => Promise<void>) => Promise<T>,signal?: AbortSignal): Promise<T> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input));
  let files: WslEnrollmentFiles|undefined;
  try {
   signal?.throwIfAborted();
   const s=this.scope(await this.authorize(intent,signal),intent); await prepareEnrollmentKernelLock();signal?.throwIfAborted();
   const probeId='11111111-1111-4111-8111-111111111111', probePath=join(s.namespaceRoot,'anchors',probeId);
   enrollmentPath(probePath);
   canonicalJson({version:1,domain:'wsl-linux-enrollment-operation-v1',intent,intentDigest:'a'.repeat(64),hostPendingDigest:'a'.repeat(64),targetInstallationId:probeId,
    installationId:probeId,stateRoot:probePath,phase:'reserved',anchorIdentity:{filesystemUuid:s.filesystemUuid,inode:'9'.repeat(20)}},65536);
   const assertScope=async()=>{signal?.throwIfAborted();if(!equal(this.scope(await this.authorize(intent,signal),intent),s))return refuseEnrollment('context');signal?.throwIfAborted(); files!.recheck();};
   files=new WslEnrollmentFiles(s,{signal,fault:this.filesystemFault}); this.initialize(files,s,create);
   return await files.lock(s.namespaceRoot,async()=>{await assertScope();this.initialize(files!,s,false);const result=await work(files!,s,assertScope);await assertScope();return result;});
  } catch (error) { throw new WslLinuxEnrollmentError(error instanceof WslEnrollmentStorageError?error.reason:'recovery',intent.enrollmentId,error); }
  finally { files?.close(); }
 }
 async reserve(input: WslEnrollmentIntentV1,targetInstallationId: string|null = null,signal?: AbortSignal): Promise<WslLinuxReservationRecordV1> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input)), intentDigest=wslLinuxEnrollmentIntentDigest(intent,targetInstallationId);
  return this.access(intent,true,async(files,s,assertScope)=>{
   const directory=join(s.namespaceRoot,'operations'), operations=this.operations(files,s);
   this.profileCommits(files,s,operations);
   let value=operations.find(x=>x.intent.enrollmentId===intent.enrollmentId);
   if (value&&value.intentDigest!==intentDigest) return refuseEnrollment('context');
   const anchors=files.entries(join(s.namespaceRoot,'anchors'),256);
   let creator: WslLinuxReservationRecordV1|undefined;
   if (targetInstallationId!==null) {
    creator=operations.find(x=>x.installationId===targetInstallationId&&x.targetInstallationId===null&&x.phase==='reserved');
    if (!creator||!equal(physicalSelection(creator.intent.selection),physicalSelection(intent.selection))) return refuseEnrollment('context');
    this.anchor(files,creator,s);
   }
   if (!value) {
    if (operations.length>=256 || (targetInstallationId===null&&anchors.length>=256)) return refuseEnrollment('capacity');
    if (operations.some(x=>profileKey(x.intent.selection)===profileKey(intent.selection)
     && (x.phase==='prepared' || x.intent.selection.generation===intent.selection.generation))) return refuseEnrollment('recovery');
    const installationId=targetInstallationId??randomUUID();
    const stateRoot=join(s.namespaceRoot,'anchors',installationId),hostPendingDigest=wslHostPendingDigest({expectedGeneration:intent.selection.generation-1,intent,binding:{...intent.selection,installationId,stateRoot}});
    value={version:1,domain:'wsl-linux-enrollment-operation-v1',intent,intentDigest,hostPendingDigest,targetInstallationId,installationId,
     stateRoot,phase:'prepared',anchorIdentity:null};
    // Both phases must fit before even the initial intent is persisted.
    canonicalJson({...value,phase:'reserved',anchorIdentity:{filesystemUuid:s.filesystemUuid,inode:'9'.repeat(20)}},65536);
    await assertScope(); files.writeNew(directory,intent.enrollmentId+'.json',value); this.hit('intent-published');
   }
   if (value.phase==='reserved') { this.anchor(files,value,s,creator??value); return value; }
   if (creator===undefined) {
    let present=true; try { lstatSync(files.path(join(s.namespaceRoot,'anchors'),value.installationId)); } catch (error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error; present=false; }
    if (!present) {
     await assertScope(); files.createDirectory(value.stateRoot); this.hit('anchor-created');
     files.writeNew(value.stateRoot,'anchor.v1.json',this.marker(value,s)); files.sync(value.stateRoot); this.hit('anchor-flushed');
    }
   }
   const identity=this.anchor(files,value,s,creator??value), next: WslLinuxReservationRecordV1={...value,phase:'reserved',anchorIdentity:identity};
   const staged=intent.enrollmentId+'.next.json', canonical=intent.enrollmentId+'.json', old=files.read(directory,staged,true);
   if (old===undefined) files.writeNew(directory,staged,next); else if (!equal(this.decode(old,s),next)) return refuseEnrollment('recovery');
   this.hit('reserved-staged'); await assertScope(); this.hit('before-reserved-rename');
   if (!equal(this.decode(files.read(directory,canonical)!,s),value) || !equal(this.decode(files.read(directory,staged)!,s),next)) return refuseEnrollment('recovery');
   files.rename(directory,staged,canonical); this.hit('after-reserved-rename');
   const found=this.decode(files.read(directory,canonical)!,s);
   if (!equal(found,next)) return refuseEnrollment('recovery'); this.anchor(files,found,s,creator??found); this.hit('reserved-readback'); return found;
  },signal);
 }
 async inspect(input: WslEnrollmentIntentV1,targetInstallationId: string|null = null,signal?: AbortSignal): Promise<WslLinuxEnrollmentInspection> {
  return this.inspectOriginal(input,targetInstallationId,signal);
 }
}
