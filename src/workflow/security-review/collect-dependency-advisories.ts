/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * collectDependencyAdvisories (s2/t6), Epic add-dedicated-security-reviews.
 *
 * Orchestrates sc2's full dependency-advisory collection: pins contentIdentity
 * before any manager runs, enumerates every manager, audits each one (gated
 * by its required-input closure, checked both before and after its audit),
 * maps raw pkg_audit output into SecurityAdvisoryMatch[], and re-verifies
 * contentIdentity once more after the last manager completes. Entirely
 * controller-side, deterministic code -- no model, tool-loop or CLI session
 * is involved (HLD s2).
 *
 * Nothing it starts runs in the reviewed repository or can be chosen by it
 * (ISSUE-4070496962fd438d): each audit runs from a private folder of checked
 * dependency data (audit-workspace.ts) with the repository off the search path,
 * and pnpm, yarn and go are reported as not audited instead of being run.
 */

import { join, relative } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { satisfies as semverSatisfies, valid as semverValid, validRange as semverValidRange } from 'semver';

import { pkgAuditTool, type Manager } from '../../daemon/tools/builtins/pkg/index.js';
import { executeTool } from '../../daemon/tools/executor.js';
import { runShell, type ShellResult } from '../../daemon/tools/shell-helper.js';
import { findReviewedProgram, reviewedRepoEnvironment } from '../../daemon/tools/reviewed-repo-env.js';
import type { ToolDeps, ToolInput, ToolResult } from '../../daemon/tools/types.js';
import { currentStepContext } from '../../shared/step-context.js';
import type { ReviewTargets } from '../artifact-core/types.js';
import { computeContentIdentity } from './content-identity.js';
import { enumerateManagers, verifyManagerClosureCoverage } from './dependency-advisories.js';
import { buildAuditWorkspace, type AuditableManager } from './audit-workspace.js';
import { normalizePythonPackageName } from './lockfile-export.js';

export interface SecurityAdvisoryMatch {
	readonly coordinate: string;
	readonly advisoryId: string;
	readonly affectedVersions: string;
	readonly severity: string;
	readonly provenance: string;
	readonly advisoryDestination: string;
}

export type PerManagerMode = 'manifest-scoped' | 'isolated-environment' | 'confined-source-copy' | 'unsupported';

export interface PerManagerModeEntry {
	readonly manager: string;
	readonly mode: PerManagerMode;
	readonly configuredDestination?: string;
}

export interface SecurityAdvisoryEvidence {
	readonly contentIdentity: string;
	readonly contentStable: boolean;
	readonly readOnly: true;
	readonly queriedCoordinates: readonly string[];
	readonly matches: readonly SecurityAdvisoryMatch[];
	readonly perManagerMode: readonly PerManagerModeEntry[];
	readonly unresolvedDependencies: readonly string[];
	readonly unavailableSources: readonly string[];
}

/** How each manager is audited. npm, cargo and the Python managers are each run
 *  from a private folder holding checked dependency data (audit-workspace.ts);
 *  pnpm, yarn and go are not run at all. */
const MANAGER_MODE: Record<Manager, PerManagerMode> = {
	npm: 'manifest-scoped', cargo: 'manifest-scoped', pip: 'manifest-scoped', pipenv: 'manifest-scoped', poetry: 'manifest-scoped',
	pnpm: 'unsupported', yarn: 'unsupported', go: 'unsupported',
};

/** Why a manager is never run (ISSUE-4070496962fd438d). None of them loses a
 *  result: their audit output is not one this review can read. */
const NOT_RUN_REASON: Record<Exclude<Manager, AuditableManager>, string> = {
	pnpm: 'pnpm is not run: it can execute code supplied by the repository, and its audit output cannot be read',
	yarn: 'yarn is not run: it can execute code supplied by the repository, and its audit output cannot be read',
	go: 'govulncheck is not run: its audit output cannot be read',
};

function isAuditable(manager: Manager): manager is AuditableManager {
	return manager !== 'pnpm' && manager !== 'yarn' && manager !== 'go';
}

/** The manager's own CONFIGURED advisory destination -- explicitly a
 *  configured value, never claimed as independently observed (pkg_audit's
 *  own output carries no network trace to observe from). npm's is asked of npm
 *  itself (resolveNpmRegistry). */
const MANAGER_DESTINATION: Record<Exclude<AuditableManager, 'npm'>, string> = {
	cargo: 'https://rustsec.org (cargo-audit advisory database)',
	pip: 'PyPI Advisory Database (pip-audit)',
	pipenv: 'PyPI Advisory Database (pip-audit)',
	poetry: 'PyPI Advisory Database (pip-audit)',
};

/** The actual subprocess call resolveNpmRegistry makes, overridable for unit
 *  tests (so collectDependencyAdvisories' own orchestration can be
 *  exercised without a real npm binary). No argument resets to the real
 *  runShell. */
type ConfigGet = (argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv, reviewedRepo: string) => Promise<ShellResult>;
const realConfigGet: ConfigGet = async (argv, cwd, env, reviewedRepo) => {
	// The program is located and checked first, and exactly that file is started.
	const program = findReviewedProgram(argv[0]!, reviewedRepo, env);
	if (!program.ok) { return { stdout: '', stderr: program.reason, code: null, spawnError: true, timedOut: false, stdoutTruncated: false }; }
	return runShell([program.path, ...argv.slice(1)], { cwd, env, timeoutMs: 10_000 });
};
let runConfigGet: ConfigGet = realConfigGet;
export function _setConfigGetForTests(fn?: ConfigGet): void {
	runConfigGet = fn ?? realConfigGet;
}

/** npm's effective registry. A hand-rolled reading of npm's configuration (the
 *  environment variables, the user and global files) can never faithfully
 *  reproduce npm's own resolution, so npm's `config get registry` IS that
 *  loader, run for real in the audit folder, which holds the project's literal
 *  registry lines -- never claimed as independently observed, same as every
 *  other manager's own CONFIGURED destination. A failure to run it (binary
 *  missing, non-zero exit, a timeout) is reported as `unknown` rather than
 *  silently falling back to a guessed default. */
async function resolveNpmRegistry(manager: 'npm', auditDir: string, env: NodeJS.ProcessEnv, auditLabel: string, reviewedRepo: string): Promise<string> {
	try {
		const result = await runConfigGet([manager, 'config', 'get', 'registry'], auditDir, env, reviewedRepo);
		if (!result.spawnError && !result.timedOut && result.code === 0) {
			const value = result.stdout.trim();
			if (value.length > 0 && value.toLowerCase() !== 'undefined') { return `${value} (${auditLabel})`; }
		}
	} catch { /* fall through to unknown */ }
	return `unknown (${auditLabel}) -- could not resolve ${manager}'s own effective registry configuration`;
}

async function resolveConfiguredDestination(manager: AuditableManager, auditDir: string, env: NodeJS.ProcessEnv, reviewedRepo: string): Promise<string> {
	if (manager === 'npm') { return resolveNpmRegistry(manager, auditDir, env, `${manager} audit`, reviewedRepo); }
	return MANAGER_DESTINATION[manager];
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null;
}

/** Whether `version` falls inside `range`, per node-semver's own grammar --
 *  'unknown' (never silently treated as a match) when either side isn't a
 *  valid semver version/range npm's own tooling would recognize. */
function evaluateSemverRange(version: string, range: string): 'in' | 'out' | 'unknown' {
	if (semverValid(version) === null || semverValidRange(range) === null) { return 'unknown'; }
	try {
		return semverSatisfies(version, range, { includePrerelease: true }) ? 'in' : 'out';
	} catch {
		return 'unknown';
	}
}

/** pip-audit's JSON output: either a bare array of dependency entries, or
 *  `{ dependencies: [...] }`, each `{ name, version, vulns: [...] }`. A
 *  dependency with an empty `vulns` ARRAY is a cleanly-checked coordinate; a
 *  dependency carrying no `vulns` key at all (or a non-array value) was never
 *  actually checked by pip-audit -- an unresolved coordinate, not a clean
 *  one, so it must never be reported as cleanly audited. */
function mapPipAuditOutput(parsed: unknown, advisoryDestination: string, coordinatePrefix: string, allowedNames: ReadonlySet<string> | undefined): { matches: SecurityAdvisoryMatch[]; cleanCoordinates: string[]; unresolvedCoordinates: string[]; rejectedNames: string[] } | undefined {
	const deps = Array.isArray(parsed) ? parsed : (isRecord(parsed) && Array.isArray(parsed.dependencies) ? parsed.dependencies : undefined);
	if (deps === undefined) { return undefined; }
	const matches: SecurityAdvisoryMatch[] = [];
	const cleanCoordinates: string[] = [];
	const unresolvedCoordinates: string[] = [];
	const rejectedNames: string[] = [];
	for (const dep of deps) {
		if (!isRecord(dep) || typeof dep.name !== 'string') { continue; }
		// pip-audit returning a name never written into the requirementsPath
		// generated for it (t5's own export) means it was somehow resolved
		// anyway -- e.g. as another package's real, undeclared-on-PyPI
		// transitive dependency (a confirmed, real gap in pip-audit's own
		// --no-deps guarantee). Quarantined here rather than accepted as
		// evidence about the deliberately excluded source: it must never
		// become a false "clean" report or a fabricated "confirmed finding".
		// Compare PEP-503-normalized names -- pip-audit can return a package
		// under a different, but equivalent, spelling than the one the
		// lockfile/export used (e.g. 'typing-extensions' vs 'typing_extensions'),
		// which must not be mistaken for an unexpected/excluded package.
		if (allowedNames !== undefined && !allowedNames.has(normalizePythonPackageName(dep.name))) { rejectedNames.push(dep.name); continue; }
		const version = typeof dep.version === 'string' ? dep.version : '';
		const coordinate = `${coordinatePrefix}${dep.name}@${version}`;
		if (!Array.isArray(dep.vulns)) { unresolvedCoordinates.push(coordinate); continue; }
		if (dep.vulns.length === 0) { cleanCoordinates.push(coordinate); continue; }
		// A non-empty vulns array whose entries are all malformed (not an
		// object -- e.g. [null]) carries no usable advisory data; it is NOT
		// a clean report (pip-audit reported something) and must not be
		// silently dropped -- route it to unresolved like any other
		// not-definitely-resolved coordinate.
		let matchedAny = false;
		for (const vuln of dep.vulns) {
			if (!isRecord(vuln)) { continue; }
			matchedAny = true;
			matches.push({
				coordinate,
				advisoryId: typeof vuln.id === 'string' ? vuln.id : 'unknown',
				affectedVersions: Array.isArray(vuln.fix_versions) && vuln.fix_versions.length > 0 ? `fixed in ${(vuln.fix_versions as unknown[]).join(', ')}` : version,
				severity: 'unknown',
				provenance: 'pip-audit',
				advisoryDestination,
			});
		}
		if (!matchedAny) { unresolvedCoordinates.push(coordinate); }
	}
	return { matches, cleanCoordinates, unresolvedCoordinates, rejectedNames };
}

/** The inventory of the lockfile that was AUDITED (the audit folder's copy, never
 *  the project's file, which may have changed since): every distinct (name,
 *  version) instance it carries -- NOT a single Map<name, version>, since the same
 *  package name can legitimately resolve to more than one installed
 *  version (e.g. a transitive dependency pinned to a different version
 *  than the top-level one) and collapsing them would both misreport an
 *  unrelated version as vulnerable and drop the other installed version
 *  from clean accounting entirely. `versionByPath` (npm/pnpm only) maps a
 *  lockfile's own `node_modules/...` install path -- the exact string
 *  `npm audit --json`'s own `vulnerabilities[name].nodes` array uses -- to
 *  that specific instance's locked version, so a vulnerability can be
 *  attributed to the actual affected instance(s), not a guessed one.
 *
 *  `unverified` holds the 'name@version' instances the advisory source cannot
 *  vouch for, because the package is not the registry's own release of that name
 *  and version: such an instance is never counted as clean. `gaps` says so, one
 *  note per instance or entry. */
interface LockfileInventory {
	readonly versionsByName: Map<string, Set<string>>;
	readonly versionByPath: Map<string, string>;
	readonly unverified: Set<string>;
	/** The lockfile paths of the instances that are unverified, so copies that share a name and version keep their own source. */
	readonly unverifiedPaths: Set<string>;
	/** The 'name@version' instances that have at least one verified copy. */
	readonly verifiedKeys: Set<string>;
	readonly gaps: Set<string>;
}

function emptyInventory(): LockfileInventory {
	return { versionsByName: new Map(), versionByPath: new Map(), unverified: new Set(), unverifiedPaths: new Set(), verifiedKeys: new Set(), gaps: new Set() };
}

function addVersion(versionsByName: Map<string, Set<string>>, name: string, version: string): void {
	const existing = versionsByName.get(name);
	if (existing === undefined) { versionsByName.set(name, new Set([version])); } else { existing.add(version); }
}

/** Notes an instance no advisory result speaks for. A version that is not a plain
 *  release is an address or a path, and is not repeated. */
function addGap(inventory: LockfileInventory, coordinatePrefix: string, name: string, version: string | undefined, why: string): void {
	const shown = version !== undefined && EXACT_VERSION.test(version) ? `@${version}` : '';
	inventory.gaps.add(`${coordinatePrefix}${name}${shown}: not verified -- ${why}`);
}

/** A released version, as npm and cargo write one. */
const EXACT_VERSION = /^v?[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** The public registries a lockfile's addresses commonly name. They share one advisory database. */
const PUBLIC_REGISTRY_PREFIXES = ['https://registry.npmjs.org/', 'https://registry.yarnpkg.com/'];

/** The address prefixes whose tarballs the audit can vouch for. The audit asks ONE registry for
 *  advisories, and only a release from that registry (its whole address, path included) is known to be
 *  covered by the answer. The public registries count only when the audit's registry IS one of them: a
 *  private registry can answer "nothing found" without serving the public advisory database, which says
 *  nothing about a release taken from the public registry. With no registry resolved, nothing is vouched for. */
function trustedRegistryPrefixes(configuredDestination: string): readonly string[] {
	const address = /^(https?:\/\/\S+) \(/.exec(configuredDestination)?.[1];
	if (address === undefined) { return []; }
	let prefix: string;
	try {
		const href = new URL(address).href;
		prefix = href.endsWith('/') ? href : `${href}/`;
	} catch {
		return [];
	}
	return PUBLIC_REGISTRY_PREFIXES.some(publicPrefix => prefix.startsWith(publicPrefix)) ? [...PUBLIC_REGISTRY_PREFIXES, prefix] : [prefix];
}

/** Whether `resolved` is a tarball of exactly this release from a registry the audit speaks for:
 *  '<registry>/<name>/-/<name without scope>-<version>.tgz'. */
function isRegistryTarball(resolved: string, name: string, version: string, prefixes: readonly string[]): boolean {
	let path: string;
	try {
		const url = new URL(resolved);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') { return false; }
		if (!prefixes.some(prefix => url.href.startsWith(prefix))) { return false; }
		path = decodeURIComponent(url.pathname);
	} catch {
		return false;
	}
	const base = name.slice(name.indexOf('/') + 1);
	return [version, version.split('+')[0]!].some(v => path.endsWith(`/${name}/-/${base}-${v}.tgz`));
}

/** npm/pnpm's own lockfile (package-lock.json/pnpm's own npm-shaped lock, when
 *  present) only lists what's INSTALLED, v2/v3 under `packages` (key
 *  `node_modules/<name>`, possibly nested, value `{ version }`), v1 under
 *  `dependencies` (key `<name>`, value `{ version }`, no path information).
 *  `npm audit --json` itself only reports VULNERABLE packages -- it never
 *  lists a clean one -- so the full installed-package inventory has to come
 *  from the lockfile to let a cleanly-audited (not vulnerable) package still
 *  be accounted for. An alias is accounted for under the name of the package it
 *  installs, which is the name npm asks about. */
function readNpmLockfileInventory(auditedDir: string, prefixes: readonly string[]): LockfileInventory {
	const inventory = emptyInventory();
	// Scopes the project sends to a registry of their own (the audited copy carries only registry lines): the
	// audit asks one registry, so an entry of such a scope that names no source is not known to come from it.
	const ownRegistryScopes = new Set<string>();
	try {
		for (const line of readFileSync(join(auditedDir, '.npmrc'), 'utf8').split('\n')) {
			const scope = /^(@[^:=\s]+):registry\s*=/.exec(line.trim())?.[1];
			if (scope !== undefined) { ownRegistryScopes.add(scope.toLowerCase()); }
		}
	} catch { /* no .npmrc in the audited copy */ }
	const record = (path: string, pathName: string, entry: Record<string, unknown>, local: boolean): void => {
		const raw = typeof entry.version === 'string' ? entry.version : undefined;
		// The older shape writes an alias as 'npm:<name>@<version>'.
		const alias = raw === undefined ? null : /^npm:(.+)@([^@]+)$/.exec(raw);
		const name = typeof entry.name === 'string' && entry.name !== '' ? entry.name : alias?.[1] ?? pathName;
		const version = alias?.[2] ?? raw;
		if (version === undefined) {
			addGap(inventory, 'npm:', name, undefined, 'the lockfile gives no version');
			return;
		}
		addVersion(inventory.versionsByName, name, version);
		inventory.versionByPath.set(path, version);
		const resolved = typeof entry.resolved === 'string' ? entry.resolved : undefined;
		// No source at all means the configured registry -- when that registry is known.
		const why = local ? 'it is a local package of the project'
			: !EXACT_VERSION.test(version) ? 'it does not come from the registry the audit asked'
			: prefixes.length === 0 ? 'the registry the audit asked could not be established'
			: resolved !== undefined && !isRegistryTarball(resolved, name, version, prefixes) ? 'it does not come from the registry the audit asked'
			: resolved === undefined && name.startsWith('@') && ownRegistryScopes.has((name.split('/')[0] ?? '').toLowerCase()) ? 'its scope has a registry of its own, which the audit did not ask'
			: undefined;
		if (why !== undefined) {
			inventory.unverified.add(`${name}@${version}`);
			inventory.unverifiedPaths.add(path);
			addGap(inventory, 'npm:', name, version, why);
		} else {
			inventory.verifiedKeys.add(`${name}@${version}`);
		}
	};
	try {
		const data: unknown = JSON.parse(readFileSync(join(auditedDir, 'package-lock.json'), 'utf8'));
		if (!isRecord(data)) { return inventory; }
		if (isRecord(data.packages)) {
			const packages = data.packages;
			for (const [key, value] of Object.entries(packages)) {
				if (key === '' || !isRecord(value)) { continue; }
				const name = key.replace(/^.*node_modules\//, '');
				if (name.length === 0) { continue; }
				// A link stands for the entry it points at, which says what it is.
				if (value.link === true) {
					const target = typeof value.resolved === 'string' ? value.resolved.replace(/^file:/i, '') : '';
					if (!Object.hasOwn(packages, target)) { addGap(inventory, 'npm:', name, undefined, 'it is a local package of the project'); }
					continue;
				}
				record(key, name, value, !/(?:^|\/)node_modules\//.test(key));
			}
		} else if (isRecord(data.dependencies)) {
			// v1's own nested shape: each dependency entry can carry its own
			// 'dependencies' sub-object for packages it bundles a DIFFERENT
			// version of than the top level -- walking only the top level
			// misses every such nested instance entirely (both its version,
			// for clean accounting, and its node_modules path, for resolving
			// which instance an audit finding actually names).
			const walk = (deps: Record<string, unknown>, parentPath: string): void => {
				for (const [name, value] of Object.entries(deps)) {
					if (!isRecord(value)) { continue; }
					const path = `${parentPath}node_modules/${name}`;
					record(path, name, value, false);
					if (isRecord(value.dependencies)) { walk(value.dependencies, `${path}/`); }
				}
			};
			walk(data.dependencies, '');
		}
	} catch { /* not JSON -- an empty inventory just means no clean coordinates get added */ }
	return inventory;
}

/** Cargo.lock's own `[[package]]` blocks (name/version/source) -- the full,
 *  resolved dependency inventory, preserving every distinct version of a
 *  crate present in the lock (cargo allows more than one major version of
 *  the same crate to coexist); `cargo audit --json` itself only reports
 *  vulnerable packages, so this is the only source for a clean one. RustSec
 *  speaks for crates.io releases only: a local crate (no source), a git
 *  dependency or another registry's crate is never counted as clean. */
function readCargoInventory(auditedDir: string): LockfileInventory {
	const inventory = emptyInventory();
	try {
		const content = readFileSync(join(auditedDir, 'Cargo.lock'), 'utf8');
		// cargo writes no multi-line string; inside one, a line is not what it looks like.
		if (content.includes('\"\"\"') || content.includes("'''")) {
			inventory.gaps.add('cargo: not verified -- Cargo.lock holds a multi-line string and cannot be read line by line');
			return inventory;
		}
		let block: Map<string, string> | undefined;
		const flush = (): void => {
			const name = block?.get('name');
			const version = block?.get('version');
			if (name === undefined || version === undefined) { return; }
			addVersion(inventory.versionsByName, name, version);
			const source = block!.get('source');
			if (source !== 'registry+https://github.com/rust-lang/crates.io-index' && source !== 'sparse+https://index.crates.io/') {
				inventory.unverified.add(`${name}@${version}`);
				addGap(inventory, 'cargo:', name, version, source === undefined ? 'it is a local crate of the project' : 'it does not come from crates.io');
			}
		};
		for (const rawLine of content.split('\n')) {
			const line = rawLine.trim();
			// Any table header ends the block before it.
			if (line.startsWith('[')) { flush(); block = line === '[[package]]' ? new Map() : undefined; continue; }
			const m = /^(name|version|source)\s*=\s*"([^"]*)"/.exec(line);
			if (m !== null) { block?.set(m[1]!, m[2]!); }
		}
		flush();
	} catch { /* unreadable -- an empty inventory just means no clean coordinates get added */ }
	return inventory;
}

/** What one manager's audit output amounts to. `gaps` are notes on instances the
 *  output cannot speak for. */
interface MappedAudit {
	readonly matches: SecurityAdvisoryMatch[];
	readonly cleanCoordinates: string[];
	readonly unresolvedCoordinates: string[];
	readonly rejectedNames: string[];
	readonly gaps: readonly string[];
}

/** npm/pnpm's `audit --json` output: `{ vulnerabilities: { <pkgName>: { range, severity, via: [...] } } }`.
 *  Each `via` entry is EITHER an advisory object OR a bare string naming another
 *  vulnerable package this one depends on (npm's own "vulnerable via a dependency"
 *  chain notation) -- a `via` array that is non-empty but contains only strings
 *  still means this package IS vulnerable (transitively), just with no advisory
 *  details of its own in this entry; it must never be reported as cleanly audited. */
function mapNpmAuditOutput(parsed: unknown, advisoryDestination: string, provenance: string, coordinatePrefix: string, lockfile: LockfileInventory): MappedAudit | undefined {
	if (!isRecord(parsed) || !isRecord(parsed.vulnerabilities)) { return undefined; }
	const matches: SecurityAdvisoryMatch[] = [];
	const unresolvedCoordinates: string[] = [];
	// A (name, version) instance that audit reported SOMETHING about, but
	// whose specific version falls outside every associated advisory's own
	// range -- genuinely not affected, not merely "audit never mentioned
	// it" (that latter case is handled below via the lockfile inventory).
	const cleanCoordinatesFromAudit: string[] = [];
	// Tracks every (name, version) INSTANCE audit actually reported on --
	// not just the bare name -- so a different installed version of the
	// same package name that audit never flagged still counts as clean.
	const accountedInstances = new Set<string>();
	for (const [pkgName, rawInfo] of Object.entries(parsed.vulnerabilities)) {
		if (!isRecord(rawInfo)) { continue; }
		const range = typeof rawInfo.range === 'string' ? rawInfo.range : '';
		// npm audit's own `nodes` array names the exact install path(s) of
		// the affected instance(s) (the SAME `node_modules/...` string the
		// lockfile's own `packages` keys use) -- resolve each to its real
		// locked version instead of guessing one. Only when no node path
		// resolves (a v1 lockfile with no path info, or no 'nodes' at all)
		// does this fall back to every version of that bare name the
		// lockfile carries.
		const nodes = Array.isArray(rawInfo.nodes) ? rawInfo.nodes.filter((n): n is string => typeof n === 'string') : [];
		// The lockfile paths of each affected version, kept so copies that share a version keep their own source.
		const pathsByVersion = new Map<string, string[]>();
		for (const node of nodes) {
			const known = lockfile.versionByPath.get(node);
			if (known !== undefined) { pathsByVersion.set(known, [...(pathsByVersion.get(known) ?? []), node]); }
		}
		const instanceVersions = pathsByVersion.size > 0
			? [...pathsByVersion.keys()]
			: [...(lockfile.versionsByName.get(pkgName) ?? new Set<string>())];
		// No installed version is known for this package (not in the lockfile, or listed without a version):
		// the audit's own range can still name a match, but is never taken for the version of a clean instance.
		const versionsKnown = instanceVersions.length > 0;
		const versionsToReport = versionsKnown ? instanceVersions : [range];
		const via = Array.isArray(rawInfo.via) ? rawInfo.via : [];
		const advisories = via.filter(isRecord);
		// A bare STRING entry in `via` names another vulnerable package this
		// one depends on -- npm's own "vulnerable via a dependency" chain,
		// carrying no range of its own at all. A real audit entry mixes both
		// forms: one or more advisory OBJECTS (each with its own range) plus
		// string entries for the transitive chain. When an instance's version
		// falls outside every object advisory's range, that does NOT mean the
		// instance is clean if an unexplained string entry is also present --
		// npm's own `nodes` array can include an instance affected ONLY via
		// that unreferenced transitive chain, which this mapper has no range
		// to evaluate at all.
		const hasUnexplainedTransitiveVia = via.some(v => typeof v === 'string');
		for (const version of versionsToReport) {
			accountedInstances.add(`${pkgName}@${version}`);
			const coordinate = `${coordinatePrefix}${pkgName}@${version}`;
			// A version found in a lockfile entry whose source is not the registry the audit asked is only a lead:
			// the advisory is about that registry's release of this name and version. It is neither a finding nor clean.
			if (versionsKnown) {
				const key = `${pkgName}@${version}`;
				const paths = pathsByVersion.get(version);
				const verified = paths !== undefined ? paths.some(path => !lockfile.unverifiedPaths.has(path)) : lockfile.verifiedKeys.has(key) || !lockfile.unverified.has(key);
				if (!verified) { unresolvedCoordinates.push(coordinate); continue; }
			}
			// npm audit named this package in `vulnerabilities` at all, so it is
			// never treated as cleanly checked merely because this particular
			// entry's own `via` is empty -- that is audit reporting SOMETHING
			// with no explanation this mapper can evaluate, not audit reporting
			// nothing. Falling through to the lockfile-based clean sweep below
			// (by `continue`ing without recording an outcome) would silently
			// drop the instance from every bucket.
			if (via.length === 0 || advisories.length === 0) { unresolvedCoordinates.push(coordinate); continue; }
			// Each advisory names its OWN affected range (distinct advisories
			// under one package name can cover disjoint version bands, e.g.
			// one for <2.0.0 and another for >=2.0.0 <3.0.0) -- this instance's
			// actual version must satisfy an advisory's own range before that
			// advisory is reported against it; applying every advisory to every
			// instance regardless of range would attribute a finding to a
			// version it never actually affects.
			let matchedAny = false;
			let uncertainAny = false;
			for (const advisory of advisories) {
				const advisoryRange = typeof advisory.range === 'string' ? advisory.range : range;
				const evaluation = evaluateSemverRange(version, advisoryRange);
				if (evaluation === 'unknown') { uncertainAny = true; continue; }
				if (evaluation === 'out') { continue; }
				matchedAny = true;
				matches.push({
					coordinate,
					advisoryId: typeof advisory.url === 'string' ? advisory.url : String(advisory.source ?? pkgName),
					affectedVersions: advisoryRange,
					severity: typeof advisory.severity === 'string' ? advisory.severity : 'unknown',
					provenance,
					advisoryDestination,
				});
			}
			if (!matchedAny) {
				// Clean only when every advisory's range genuinely excludes this
				// instance AND there is no unexplained transitive chain left
				// unaccounted for; uncertain (never silently clean) when a
				// range/version couldn't be evaluated OR a string via entry
				// could mean this instance is vulnerable via a chain this
				// mapper cannot itself verify.
				// An audit range stands in for an installed version only to report a match: it is never evidence of a clean one.
				if (uncertainAny || hasUnexplainedTransitiveVia || !versionsKnown) { unresolvedCoordinates.push(coordinate); }
				else if (!lockfile.unverified.has(`${pkgName}@${version}`)) { cleanCoordinatesFromAudit.push(coordinate); }
			}
		}
	}
	// npm/pnpm's own audit output lists ONLY vulnerable packages -- the
	// lockfile is the only source for the full installed inventory, so
	// every (name, version) instance it carries that audit never flagged
	// is the cleanly-checked set -- preserving every instance, not just one
	// per name.
	const cleanCoordinates: string[] = [...cleanCoordinatesFromAudit];
	for (const [name, versions] of lockfile.versionsByName) {
		for (const version of versions) {
			const instance = `${name}@${version}`;
			if (!accountedInstances.has(instance) && !lockfile.unverified.has(instance)) { cleanCoordinates.push(`${coordinatePrefix}${instance}`); }
		}
	}
	return { matches, cleanCoordinates, unresolvedCoordinates, rejectedNames: [], gaps: [...lockfile.gaps] };
}

/** cargo-audit's `--json` output: `{ vulnerabilities: { list: [ { package, advisory } ] } }`. Like npm audit,
 *  cargo-audit itself only reports vulnerable packages; Cargo.lock is the
 *  source for the clean (not-flagged) part of the inventory. Each entry's
 *  own `package.version` is cargo-audit's own report of the SPECIFIC
 *  affected instance -- used directly, never overridden by a lockfile
 *  lookup (which, with more than one locked version of the same crate,
 *  could silently substitute the wrong one). */
function mapCargoAuditOutput(parsed: unknown, advisoryDestination: string, coordinatePrefix: string, lockfile: LockfileInventory): MappedAudit | undefined {
	if (!isRecord(parsed) || !isRecord(parsed.vulnerabilities) || !Array.isArray(parsed.vulnerabilities.list)) { return undefined; }
	const matches: SecurityAdvisoryMatch[] = [];
	const accountedInstances = new Set<string>();
	for (const entry of parsed.vulnerabilities.list) {
		if (!isRecord(entry)) { continue; }
		const pkg = isRecord(entry.package) ? entry.package : {};
		const advisory = isRecord(entry.advisory) ? entry.advisory : {};
		const name = typeof pkg.name === 'string' ? pkg.name : 'unknown';
		const version = typeof pkg.version === 'string' ? pkg.version : '';
		accountedInstances.add(`${name}@${version}`);
		matches.push({
			coordinate: `${coordinatePrefix}${name}@${version}`,
			advisoryId: typeof advisory.id === 'string' ? advisory.id : 'unknown',
			affectedVersions: version,
			severity: typeof advisory.severity === 'string' ? advisory.severity : 'unknown',
			provenance: 'cargo audit',
			advisoryDestination,
		});
	}
	const cleanCoordinates: string[] = [];
	for (const [name, versions] of lockfile.versionsByName) {
		for (const version of versions) {
			const instance = `${name}@${version}`;
			if (!accountedInstances.has(instance) && !lockfile.unverified.has(instance)) { cleanCoordinates.push(`${coordinatePrefix}${instance}`); }
		}
	}
	return { matches, cleanCoordinates, unresolvedCoordinates: [], rejectedNames: [], gaps: [...lockfile.gaps] };
}

/** Maps one manager's raw pkg_audit output into SecurityAdvisoryMatch[] plus the
 *  coordinates that were cleanly checked with no match. Returns undefined when
 *  the output cannot be structurally mapped (yarn's NDJSON, go's plain-text
 *  govulncheck output) -- an execution gap, recorded in unavailableSources by
 *  the caller, never a thrown error. */
function mapAuditOutput(manager: Manager, auditedDir: string, parsed: unknown, advisoryDestination: string, allowedNames: ReadonlySet<string> | undefined): MappedAudit | undefined {
	// Every coordinate is prefixed with its own manager: different ecosystems
	// can share a bare package name (npm's and PyPI's own "flask" are
	// different packages) without being the same coordinate, so the prefix
	// is what makes coordinate-string equality actually mean "the same
	// dependency", both for matching/deduplication here and for the
	// exclusivity reconciliation in collectDependencyAdvisories.
	const coordinatePrefix = `${manager}:`;
	if (manager === 'pip' || manager === 'pipenv' || manager === 'poetry') {
		const mapped = mapPipAuditOutput(parsed, advisoryDestination, coordinatePrefix, allowedNames);
		return mapped === undefined ? undefined : { ...mapped, gaps: [] };
	}
	if (manager === 'npm' || manager === 'pnpm') { return mapNpmAuditOutput(parsed, advisoryDestination, `${manager} audit`, coordinatePrefix, readNpmLockfileInventory(auditedDir, trustedRegistryPrefixes(advisoryDestination))); }
	if (manager === 'cargo') { return mapCargoAuditOutput(parsed, advisoryDestination, coordinatePrefix, readCargoInventory(auditedDir)); }
	return undefined;
}

interface PkgAuditResultData {
	readonly manager: string;
	readonly exitCode: number | null;
	readonly parsed: unknown;
	readonly stdout: string;
	readonly stderr: string;
}

/** executeTool's assertExplicitConnectionExecution rejects a call made under a bound
 *  connection-execution context unless that EXACT trusted carrier is passed through
 *  explicitly -- omitting it is only safe for a genuinely unbound caller. Reading the
 *  ambient one from the step context (undefined outside any step call) and threading
 *  it through keeps both cases working with the same deps shape. */
function makeToolDeps(repoPath: string): ToolDeps {
	return { sessionId: 'security-review-s2', repoPath, send: () => undefined, requestId: 0, caller: 'workflow', connectionExecution: currentStepContext()?.connectionExecution };
}

/** The pkg_audit invocation, overridable for unit tests (so collectDependencyAdvisories'
 *  own orchestration logic can be exercised without a real subprocess). Routed through
 *  the shared executeTool dispatcher (never pkgAuditTool.execute directly), per the
 *  build's own forbidden-spawn-scan gate -- a builtin tool's execute is only called from
 *  inside the registry/executor, never from an outside caller. No argument resets to
 *  the real executeTool('pkg_audit', ...). */
let runPkgAudit: (input: ToolInput, deps: ToolDeps) => Promise<ToolResult> = (input, deps) => executeTool(pkgAuditTool.id, input, deps);
export function _setPkgAuditExecuteForTests(fn?: (input: ToolInput, deps: ToolDeps) => Promise<ToolResult>): void {
	runPkgAudit = fn ?? ((input, deps) => executeTool(pkgAuditTool.id, input, deps));
}

/** How many uncovered files one coverage-gap note names before summarising the rest (a go closure is a whole source tree). */
const MAX_NAMED_MISSING_FILES = 5;

/** How every unverified-coverage note names a manager: with the repo-relative directory it was detected in, since one
 *  repository can hold the same manager several times. */
function managerIn(repoPath: string, manager: Manager, manifestDir: string): string {
	return `${manager} in ${relative(repoPath, manifestDir) || '.'}`;
}

/** The unverified-coverage note for a detected manager whose required inputs are not all among the review targets. */
function describeUncoveredManager(repoPath: string, manager: Manager, manifestDir: string, missing: readonly string[]): string {
	const named = missing.slice(0, MAX_NAMED_MISSING_FILES)
		.map(file => existsSync(join(repoPath, file)) ? file : `${file} (not present)`);
	const rest = missing.length - named.length;
	return `${managerIn(repoPath, manager, manifestDir)}: not audited -- the review targets do not include `
		+ `${named.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}

/**
 * Orchestrates sc2's dependency-advisory collection for `repoPath` scoped to
 * `targets`. The FIRST computeContentIdentity call's own precondition
 * failure (e.g. repoPath not registered) propagates -- nothing has run yet,
 * so there is nothing to report gaps against. Every later failure (a
 * manager-level audit, closure-coverage check, or the post-collection
 * re-read) becomes an explicit perManagerMode entry, an unavailableSources
 * entry, or contentStable:false -- never an exception.
 */
export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {
	const contentIdentity = await computeContentIdentity(repoPath, targets);

	const { managers, ambiguities } = enumerateManagers(repoPath, targets);

	// A coordinate (manager-specific name@version string) is either an entry
	// left out of an audit folder (recorded directly into unresolvedDependencies,
	// and never reaching pkg_audit's output, since it is never written into the
	// generated file) or one of pkg_audit's own
	// actually-audited outcomes (clean, a confirmed finding, or itself
	// unresolved per mapAuditOutput). The only EXACT-coordinate collision
	// that can occur within pkg_audit's own output is the same literal
	// coordinate string appearing as both a match and a clean report
	// (duplicate/conflicting raw entries); that is deduplicated after the
	// loop, below -- a confirmed finding always outranks a clean report of
	// the IDENTICAL coordinate. A bare package NAME shared between an
	// unresolved gap and an unrelated manager's own confirmed finding is
	// never suppressed: different managers/ecosystems can share a package
	// name without being the same coordinate (e.g. npm's and PyPI's own
	// "flask" are different packages), and a real finding must never be
	// dropped because of an unrelated input-fidelity note elsewhere.
	const rawMatches: SecurityAdvisoryMatch[] = [];
	const rawQueriedCoordinates: string[] = [];
	// Coordinates pkg_audit itself reported as unresolved (a missing 'vulns'
	// key, or a 'via' naming only other packages) -- tracked separately from
	// unresolvedDependencies' own free-text gap notes so an exact-coordinate
	// collision with a match or a clean report (duplicate/conflicting raw
	// entries for the identical coordinate, however unlikely) can still be
	// reconciled below by the SAME match > clean > unresolved priority.
	const rawUnresolvedCoordinates: string[] = [];
	const unresolvedDependencies: string[] = [];
	// A directory where enumerateManagers found two or more managers of the
	// SAME family (e.g. both pnpm-lock.yaml and yarn.lock) is never silently
	// resolved to one -- and never silently dropped from the evidence either.
	// It is recorded as its own coverage gap, same as a manager pkg_audit
	// cannot correctly target.
	const unavailableSources: string[] = ambiguities.map(
		a => `${a.directory}: ambiguous managers (${a.managers.join(', ')}) found together -- resolve to a single manager before auditing`,
	);
	const perManagerMode: PerManagerModeEntry[] = [];
	let closureRegressed = false;

	for (const { manager, manifestDir } of managers) {
		const where = managerIn(repoPath, manager, manifestDir);
		// The report renders unavailableSources, never perManagerMode: without an
		// entry there, a manager that was not audited reads as "Unverified coverage: None".
		const notAudited = (reason: string): void => {
			perManagerMode.push({ manager, mode: 'unsupported' });
			unavailableSources.push(reason);
		};
		if (!isAuditable(manager)) {
			notAudited(`${where}: not audited -- ${NOT_RUN_REASON[manager]}`);
			continue;
		}

		const preCoverage = await verifyManagerClosureCoverage(repoPath, targets, manager, manifestDir);
		if (!preCoverage.covered) {
			notAudited(describeUncoveredManager(repoPath, manager, manifestDir, preCoverage.missing));
			continue;
		}

		// No program ever runs in the repository: it takes instructions from the
		// files of the folder it runs in.
		const built = buildAuditWorkspace(repoPath, manager, manifestDir, undefined, preCoverage.requirements);
		if (!built.ok) {
			unresolvedDependencies.push(...built.unresolvedDependencies.map(note => `${where}: ${note}`));
			notAudited(`${where}: not audited -- ${built.reason}`);
			continue;
		}
		const { workspace } = built;

		let configuredDestination: string | undefined;
		try {
			unresolvedDependencies.push(...workspace.unresolvedDependencies.map(note => `${where}: ${note}`));
			configuredDestination = await resolveConfiguredDestination(manager, workspace.dir, reviewedRepoEnvironment(repoPath), repoPath);
			const result = await runPkgAudit(
				{
					cwd: workspace.dir, manager, reviewedRepo: repoPath,
					...(workspace.requirementsPath !== undefined ? { requirementsPath: workspace.requirementsPath, noDeps: true } : {}),
				},
				makeToolDeps(repoPath),
			);
			const data = result.data as PkgAuditResultData | undefined;
			if (data === undefined) {
				unavailableSources.push(`${where}: ${result.error ?? 'audit execution failed'}`);
			} else {
				// includedNames (Python): a response naming anything not written into the
				// generated requirements is rejected, never taken as evidence.
				const mapped = mapAuditOutput(manager, workspace.dir, data.parsed, configuredDestination, workspace.includedNames);
				if (mapped === undefined) {
					unavailableSources.push(`${where}: unparseable audit output`);
				} else {
					rawMatches.push(...mapped.matches);
					rawQueriedCoordinates.push(...mapped.cleanCoordinates);
					rawUnresolvedCoordinates.push(...mapped.unresolvedCoordinates);
					unresolvedDependencies.push(...mapped.gaps.map(note => `${where}: ${note}`));
					for (const name of mapped.rejectedNames) {
						unavailableSources.push(`${where}: pkg_audit returned an unexpected dependency '${name}' not present in the generated export -- discarded, not accepted as evidence`);
					}
				}
			}
		} catch (err) {
			unavailableSources.push(`${where}: audit execution failed (${err instanceof Error ? err.message : String(err)})`);
		} finally {
			workspace.remove();
		}
		perManagerMode.push({ manager, mode: MANAGER_MODE[manager], ...(configuredDestination !== undefined ? { configuredDestination } : {}) });

		const postCoverage = await verifyManagerClosureCoverage(repoPath, targets, manager, manifestDir);
		if (!postCoverage.covered) { closureRegressed = true; }
	}

	let contentStable: boolean;
	try {
		const after = await computeContentIdentity(repoPath, targets);
		contentStable = after === contentIdentity && !closureRegressed;
	} catch {
		contentStable = false;
	}

	// A coordinate string reported under more than one outcome (duplicate or
	// conflicting raw entries for the exact same coordinate -- unusual, but
	// not impossible) is reconciled by priority: a confirmed finding (match)
	// outranks a clean report, which outranks an unresolved report. This
	// never touches unresolvedDependencies' OTHER entries (lockfile-export
	// gaps, version-uncertain pins): those are free-text, by-name/range
	// input-fidelity notes, not the audited coordinate itself, so they
	// coexist with whatever pkg_audit reports for the coordinate it actually
	// resolved -- see the module-level comment above.
	const matches = rawMatches;
	const matchedCoordinates = new Set(matches.map(m => m.coordinate));
	const queriedCoordinates = [...new Set(rawQueriedCoordinates)].filter(c => !matchedCoordinates.has(c));
	const queriedCoordinateSet = new Set(queriedCoordinates);
	for (const coordinate of new Set(rawUnresolvedCoordinates)) {
		if (matchedCoordinates.has(coordinate) || queriedCoordinateSet.has(coordinate)) { continue; }
		unresolvedDependencies.push(`${coordinate}: pkg_audit did not report a definite result for this dependency`);
	}

	return {
		contentIdentity,
		contentStable,
		readOnly: true,
		queriedCoordinates,
		matches,
		perManagerMode,
		unresolvedDependencies,
		unavailableSources,
	};
}
