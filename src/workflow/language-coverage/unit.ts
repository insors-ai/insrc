/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The LanguageUnit contract (sc1): the one registered description of a language, the registry that
 * holds the units, and the base types shared by everything that reads a project of a language.
 * Types only.
 */

import type { GraphOutcome, VersionOrder, VersionSchemeId } from './graph.js';

/** One file name a unit claims. `fileName` is matched against a file's name, case-sensitively:
 *  either the exact name, or one leading '*' followed by a suffix (`*.csproj`). A name may appear
 *  in several rules of one descriptor; the first gives the default project kind. */
export interface ClaimRule {
	readonly fileName: string;
	readonly kind: 'manifest' | 'lockfile';
	readonly projectKind: string;
}

export interface ProjectKindDescriptor {
	readonly projectKind: string;
	readonly graphSource: 'files' | 'tooling';
	/** False when the kind is recognised but never audited. */
	readonly auditable: boolean;
	readonly graphTimeoutMs: number;
}

/** The data half of a unit. */
export interface LanguageDescriptor {
	readonly languageId: string;
	readonly schemaVersion: number;
	readonly claims: readonly ClaimRule[];
	/** Case-sensitive endings of the language's source files, such as `.ts`. */
	readonly sourceSuffixes: readonly string[];
	/** Directory names, never paths. */
	readonly skipDirectoryNames: readonly string[];
	readonly projects: readonly ProjectKindDescriptor[];
	/** Regular-expression sources, matched against the repository-relative path written with '/'. */
	readonly testFileNaming: readonly string[];
	/** Null when the language gives no command. */
	readonly typecheckCommand: readonly string[] | null;
	readonly testCommand: readonly string[] | null;
	readonly resultFormat: 'tap' | 'exit-code';
	readonly versionScheme: VersionSchemeId;
}

export interface ClaimedProject {
	readonly languageId: string;
	readonly projectKind: string;
	readonly directory: string;
	readonly manifests: readonly string[];
	readonly lockfiles: readonly string[];
}

/** The read-only view of the repository a hook is given. Paths are relative to the repository;
 *  a listed directory name ends in '/'. */
export interface RepositoryFiles {
	list(directory: string): readonly string[];
	read(path: string): Promise<string>;
}

export interface ToolingRequest {
	readonly program: string;
	readonly args: readonly string[];
	readonly timeoutMs: number;
}

export interface ToolingResult {
	readonly exitCode: number | null;
	readonly stdout: string;
	readonly stderr: string;
	readonly timedOut: boolean;
}

export interface ToolingSession {
	readonly workspace: string;
	/** Runs in the project's directory. */
	run(request: ToolingRequest): Promise<ToolingResult>;
	/** Ends anything still running; safe to call during a run. */
	close(): Promise<{ readonly checkoutUnchanged: boolean }>;
}

export interface ToolingRefusal {
	readonly reason: 'permission-off' | 'setting-unreadable' | 'unavailable';
	readonly detail: string;
}

export interface ToolingSessionProvider {
	/** An abort of `signal` ends the session. */
	sessionFor(project: ClaimedProject, signal?: AbortSignal): Promise<ToolingSession | ToolingRefusal>;
}

/** A per-repo setting that could not be read. It is never treated as empty or as a default. */
export interface SettingUnreadable {
	readonly unreadable: true;
	readonly detail: string;
}

/** The behaviour half of a unit; each hook is optional. Registration fixes the description and which
 *  methods are the hooks, not what the object they are bound to holds. A hook's answer depends only
 *  on what it is given, and anything it remembers between calls must not change that answer. */
export interface LanguageHooks {
	readGraph?(project: ClaimedProject, files: RepositoryFiles): Promise<GraphOutcome>;
	/** A hook that reads a file its tool wrote must not follow links. */
	resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>;
	compareVersions?(a: string, b: string): VersionOrder;
}

export interface LanguageUnit {
	readonly descriptor: LanguageDescriptor;
	readonly hooks: LanguageHooks;
}

export interface RegistrationRefusal {
	readonly languageId: string;
	readonly missing: readonly string[];
	readonly inconsistent: readonly string[];
}

export type RegistrationOutcome =
	| { readonly registered: true; readonly languageId: string }
	| { readonly registered: false; readonly refusal: RegistrationRefusal };

export interface LanguageRegistry {
	register(unit: LanguageUnit): RegistrationOutcome;
	units(): readonly LanguageUnit[];
}

export interface LanguageRegistryFactory {
	empty(): LanguageRegistry;
	shipped(): LanguageRegistry;
}
