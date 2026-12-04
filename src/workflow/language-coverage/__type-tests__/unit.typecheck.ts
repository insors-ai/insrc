/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Compile-time checks of the sc1 shapes. Nothing here runs.
 *
 * Each @ts-expect-error line must really be an error: tsc reports an unused directive, so a
 * change that widens a field's type, drops `readonly`, or makes an optional field required
 * fails the check.
 */

import type {
	ClaimedProject, ClaimRule, LanguageDescriptor, LanguageHooks, LanguageRegistry, LanguageRegistryFactory, LanguageUnit,
	ProjectKindDescriptor, RegistrationOutcome, RegistrationRefusal, RepositoryFiles, SettingUnreadable, ToolingRefusal,
	ToolingRequest, ToolingResult, ToolingSession, ToolingSessionProvider,
} from '../unit.js';

/** True iff A and B are the exact same type. */
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

// Exact keys: an added or removed member of any name fails to compile.
const _descriptorKeys: Equal<keyof LanguageDescriptor,
	'languageId' | 'schemaVersion' | 'claims' | 'sourceSuffixes' | 'skipDirectoryNames' | 'projects' |
	'testFileNaming' | 'typecheckCommand' | 'testCommand' | 'resultFormat' | 'versionScheme'> = true;
const _claimKeys: Equal<keyof ClaimRule, 'fileName' | 'kind' | 'projectKind'> = true;
const _claimKind: Equal<ClaimRule['kind'], 'manifest' | 'lockfile'> = true;
const _projectKindKeys: Equal<keyof ProjectKindDescriptor, 'projectKind' | 'graphSource' | 'auditable' | 'graphTimeoutMs'> = true;
const _graphSource: Equal<ProjectKindDescriptor['graphSource'], 'files' | 'tooling'> = true;
const _resultFormat: Equal<LanguageDescriptor['resultFormat'], 'tap' | 'exit-code'> = true;
const _claimedKeys: Equal<keyof ClaimedProject, 'languageId' | 'projectKind' | 'directory' | 'manifests' | 'lockfiles'> = true;
const _filesKeys: Equal<keyof RepositoryFiles, 'list' | 'read'> = true;
const _hookKeys: Equal<keyof LanguageHooks, 'readGraph' | 'resolveWithTooling' | 'compareVersions'> = true;
const _unitKeys: Equal<keyof LanguageUnit, 'descriptor' | 'hooks'> = true;
const _refusalKeys: Equal<keyof RegistrationRefusal, 'languageId' | 'missing' | 'inconsistent'> = true;
const _registryKeys: Equal<keyof LanguageRegistry, 'register' | 'units'> = true;
const _factoryKeys: Equal<keyof LanguageRegistryFactory, 'empty' | 'shipped'> = true;
const _requestKeys: Equal<keyof ToolingRequest, 'program' | 'args' | 'timeoutMs'> = true;
const _resultKeys: Equal<keyof ToolingResult, 'exitCode' | 'stdout' | 'stderr' | 'timedOut'> = true;
const _sessionKeys: Equal<keyof ToolingSession, 'workspace' | 'run' | 'close'> = true;
const _providerKeys: Equal<keyof ToolingSessionProvider, 'sessionFor'> = true;
const _refusalReason: Equal<ToolingRefusal['reason'], 'permission-off' | 'setting-unreadable' | 'unavailable'> = true;
const _unreadableKeys: Equal<keyof SettingUnreadable, 'unreadable' | 'detail'> = true;
void [_descriptorKeys, _claimKeys, _claimKind, _projectKindKeys, _graphSource, _resultFormat, _claimedKeys, _filesKeys, _hookKeys, _unitKeys,
	_refusalKeys, _registryKeys, _factoryKeys, _requestKeys, _resultKeys, _sessionKeys, _providerKeys, _refusalReason, _unreadableKeys];

declare const descriptor: LanguageDescriptor;
declare const project: ClaimedProject;
declare const provider: ToolingSessionProvider;

// Every hook is optional.
const _noHooks: LanguageHooks = {};
void _noHooks;

// A language may give no command, but must say so.
const _noCommands: LanguageDescriptor = { ...descriptor, typecheckCommand: null, testCommand: null };
void _noCommands;
const { typecheckCommand: _typecheck, ...withoutTypecheck } = descriptor;
// @ts-expect-error an absent command key is not a descriptor
const _absentCommand: LanguageDescriptor = withoutTypecheck;
const { sourceSuffixes: _suffixes, ...withoutSuffixes } = descriptor;
// @ts-expect-error sourceSuffixes is required
const _absentSuffixes: LanguageDescriptor = withoutSuffixes;
void [_typecheck, _absentCommand, _suffixes, _absentSuffixes];

// @ts-expect-error a descriptor's fields are read-only
descriptor.languageId = 'other';

// The signal of sessionFor is optional, and is an AbortSignal.
void provider.sessionFor(project);
void provider.sessionFor(project, new AbortController().signal);
// @ts-expect-error the signal is not a string
void provider.sessionFor(project, 'stop');

// The outcome is a union: a registration carries the id, a refusal carries the lists.
declare const outcome: RegistrationOutcome;
if (outcome.registered) {
	const _id: string = outcome.languageId;
	// @ts-expect-error a registration carries no refusal
	void outcome.refusal;
	void _id;
} else {
	const _refusal: RegistrationRefusal = outcome.refusal;
	// @ts-expect-error a refusal outcome carries no languageId of its own
	void outcome.languageId;
	void _refusal;
}

// @ts-expect-error a setting that was read is not 'unreadable'
const _readable: SettingUnreadable = { unreadable: false, detail: '' };
void _readable;
