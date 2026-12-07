/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { createHash } from 'node:crypto';
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslV1, parseWslJson } from './wsl-codec.js';
import type { WslBindingV1 } from './wsl-environment.js';
import type { WslEnrollmentIntentV1 } from './wsl-enrollment.js';

/** Host metadata only. Neither a pending record nor host commit proves Linux
 * enrollment. T8 must confirm both durable owners before exposing a binding. */
export interface WslHostProfilePendingV1 {
 readonly expectedGeneration: number;
 readonly intent: WslEnrollmentIntentV1;
 readonly binding: WslBindingV1;
}
export interface WslHostProfileIntentV1 {
 readonly expectedGeneration: number; readonly intent: WslEnrollmentIntentV1; readonly intentDigest: string;
}
export interface WslHostProfileOperationV1 {
 readonly pendingDigest: string; readonly payload: WslHostProfilePendingV1; readonly committed: boolean;
}
export type WslHostProfileCommandV1 = {
 readonly version: 1; readonly profileId: string;
} & (
 | { readonly operation: 'initialize'; readonly payload: Record<string, never> }
 | { readonly operation: 'inspect'; readonly payload: { readonly enrollmentId: string } }
 | { readonly operation: 'reserve-intent'; readonly payload: { readonly expectedGeneration: number; readonly intent: WslEnrollmentIntentV1 } }
 | { readonly operation: 'prepare'; readonly payload: WslHostProfilePendingV1 }
 | { readonly operation: 'commit'; readonly payload: { readonly expectedGeneration: number; readonly enrollmentId: string; readonly pendingDigest: string } }
);
export interface WslHostProfileDataV1 {
 readonly version: 1; readonly domain: 'wsl-host-profile-v1'; readonly profileId: string;
 readonly generation: number; readonly active: WslBindingV1 | null;
 readonly enrollmentId: string | null; readonly recoveryRequired: boolean;
 readonly operation: WslHostProfileOperationV1 | WslHostProfileIntentV1 | null;
}
export function isWslHostPendingOperation(value: WslHostProfileDataV1['operation']): value is WslHostProfileOperationV1 { return value!==null&&'payload' in value; }
export class WslHostProfileError extends Error {
 constructor(readonly reason: 'protocol' | 'context' | 'operation') { super(`WSL host profile refused: ${reason}`); this.name = 'WslHostProfileError'; }
}
const fail = (reason: WslHostProfileError['reason']): never => { throw new WslHostProfileError(reason); };
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || !keys.every(k => Object.hasOwn(value,k))) return fail('protocol');
 return value as Record<string, unknown>;
}
function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number {
 if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return fail('protocol'); return value;
}
const isDigest = (v: unknown): v is string => typeof v === 'string' && v.length === 64 && /^[a-f0-9]{64}$/.test(v);
const isUuid = (v: unknown): v is string => typeof v === 'string' && v.length === 36 && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function pending(value: unknown, profileId: string, sid: string): WslHostProfilePendingV1 {
 const p = record(value,['expectedGeneration','intent','binding']);
 const expected = integer(p['expectedGeneration'],0,Number.MAX_SAFE_INTEGER-1);
 const intent = decodeWslV1('WslEnrollmentIntentV1',canonicalJson(p['intent']));
 const binding = decodeWslV1('WslBindingV1',canonicalJson(p['binding']));
 if (intent.selection.profileId !== profileId || intent.selection.windowsOwnerSid !== sid || intent.selection.generation !== expected+1
  || Object.entries(intent.selection).some(([k,v]) => binding[k as keyof WslBindingV1] !== v)) return fail('context');
 return { expectedGeneration: expected, intent, binding };
}
export function wslHostPendingDigest(value: WslHostProfilePendingV1): string {
 return createHash('sha256').update('insrc.wsl.host-profile-pending.v1\0').update(canonicalJson(value)).digest('hex');
}
export function wslHostIntentDigest(value: Pick<WslHostProfileIntentV1,'expectedGeneration'|'intent'>): string {
 return createHash('sha256').update('insrc.wsl.host-profile-intent.v1\0').update(canonicalJson(value)).digest('hex');
}
/** Encode data for the fixed authenticated native owner. No caller root, command,
 * executable, release selector, adoption or deletion operation is accepted. */
export function encodeWslHostProfileCommand(input: WslHostProfileCommandV1, sid: string): string {
 const c = record(parseWslJson(canonicalJson(input),65536),['version','operation','profileId','payload']);
 if (c['version'] !== 1 || typeof c['profileId'] !== 'string' || ! /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}(?![\s\S])/.test(c['profileId'])) return fail('protocol');
 if (c['operation'] === 'initialize') record(c['payload'],[]);
 else if (c['operation'] === 'reserve-intent') {
  const p=record(c['payload'],['expectedGeneration','intent']),expected=integer(p['expectedGeneration'],0,Number.MAX_SAFE_INTEGER-1);
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(p['intent']));
  if(intent.selection.profileId!==c['profileId']||intent.selection.windowsOwnerSid!==sid||intent.selection.generation!==expected+1)return fail('context');
 }
 else if (c['operation'] === 'prepare') pending(c['payload'],c['profileId'],sid);
 else if (c['operation'] === 'inspect') { const p = record(c['payload'],['enrollmentId']); if (!isUuid(p['enrollmentId'])) return fail('protocol'); }
 else if (c['operation'] === 'commit') { const p = record(c['payload'],['expectedGeneration','enrollmentId','pendingDigest']); integer(p['expectedGeneration'],0,Number.MAX_SAFE_INTEGER-1); if (!isUuid(p['enrollmentId']) || !isDigest(p['pendingDigest'])) return fail('protocol'); }
 else return fail('operation');
 return canonicalJson(c);
}
export function decodeWslHostProfileData(input: string | Uint8Array, command: WslHostProfileCommandV1, sid: string): WslHostProfileDataV1 {
 // Validate the request too: callers cannot weaken the expected context by casts.
 encodeWslHostProfileCommand(command,sid);
 const r = record(parseWslJson(input),['version','domain','profileId','generation','active','enrollmentId','operation','recoveryRequired']);
 if (r['version'] !== 1 || r['domain'] !== 'wsl-host-profile-v1' || r['profileId'] !== command.profileId || typeof r['recoveryRequired'] !== 'boolean') return fail('protocol');
 const generation = integer(r['generation'],0);
 const expectedId = command.operation === 'initialize' ? null : command.operation === 'prepare' || command.operation==='reserve-intent' ? command.payload.intent.enrollmentId : command.payload.enrollmentId;
 if (r['enrollmentId'] !== expectedId || (r['recoveryRequired'] && command.operation !== 'inspect')) return fail('context');
 let active: WslBindingV1 | null = null;
 if (r['active'] !== null) {
  active = decodeWslV1('WslBindingV1',canonicalJson(r['active']));
  if (active.profileId !== command.profileId || active.windowsOwnerSid !== sid || active.generation !== generation || r['recoveryRequired']) return fail('context');
 } else if (!r['recoveryRequired'] && generation !== 0) return fail('protocol');
 let operation: WslHostProfileDataV1['operation'] = null;
 if (r['operation'] !== null) {
  if(typeof r['operation']==='object'&&r['operation']&&'intentDigest' in r['operation']) {
   const op=record(r['operation'],['expectedGeneration','intent','intentDigest']),expectedGeneration=integer(op['expectedGeneration'],0,Number.MAX_SAFE_INTEGER-1);
   const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(op['intent']));
   if((command.operation!=='inspect'&&command.operation!=='reserve-intent') || generation!==expectedGeneration || intent.enrollmentId!==expectedId
    || intent.selection.profileId!==command.profileId || intent.selection.windowsOwnerSid!==sid || intent.selection.generation!==expectedGeneration+1
    || op['intentDigest']!==wslHostIntentDigest({expectedGeneration,intent}))return fail('context');
   if(command.operation==='reserve-intent'&&(expectedGeneration!==command.payload.expectedGeneration||canonicalJson(intent)!==canonicalJson(command.payload.intent)))return fail('context');
   operation={expectedGeneration,intent,intentDigest:op['intentDigest'] as string};
  } else {
  const op = record(r['operation'],['pendingDigest','payload','committed']);
  const payload = pending(op['payload'],command.profileId,sid);
  if (typeof op['committed'] !== 'boolean' || op['pendingDigest'] !== wslHostPendingDigest(payload)
   || payload.intent.enrollmentId !== expectedId || (op['committed'] ? payload.binding.generation > generation : payload.expectedGeneration !== generation)) return fail('context');
  if (command.operation === 'prepare' && canonicalJson(command.payload) !== canonicalJson(payload)) return fail('context');
  if (command.operation === 'reserve-intent' && (command.payload.expectedGeneration!==payload.expectedGeneration||canonicalJson(command.payload.intent)!==canonicalJson(payload.intent))) return fail('context');
  if (command.operation === 'commit' && (!op['committed'] || op['pendingDigest'] !== command.payload.pendingDigest || payload.expectedGeneration !== command.payload.expectedGeneration || generation !== command.payload.expectedGeneration+1 || canonicalJson(active) !== canonicalJson(payload.binding))) return fail('context');
  operation = { pendingDigest: op['pendingDigest'] as string, payload, committed: op['committed'] };
  }
 } else if (command.operation === 'prepare' || command.operation === 'commit') return fail('context');
 return parseWslJson(canonicalJson({ ...r, active, operation })) as WslHostProfileDataV1;
}

/** Trusted owner adapter; t9 supplies its fixed signed image and OS job/deadline.
 * No filesystem is opened here and importing this module has no host effects. */
export interface WslFixedHostProfilePort {
 readonly profile: (operation: 'profile-v1', request: string, budgetMs: 15000 | 120000) => Promise<string | Uint8Array>;
}
export class WslHostProfileStore {
 private readonly dispatch: WslFixedHostProfilePort['profile'];
 constructor(port: WslFixedHostProfilePort, private readonly windowsOwnerSid: string) { this.dispatch = port.profile.bind(port); }
 async execute(command: WslHostProfileCommandV1, budgetMs: 15000 | 120000 = 15000): Promise<WslHostProfileDataV1> {
  if (budgetMs !== 15000 && budgetMs !== 120000) return fail('protocol');
  const encoded = encodeWslHostProfileCommand(command,this.windowsOwnerSid);
  const frozen = parseWslJson(encoded) as WslHostProfileCommandV1;
  const result = await this.dispatch('profile-v1',encoded,budgetMs);
  return decodeWslHostProfileData(result,frozen,this.windowsOwnerSid);
 }
}
