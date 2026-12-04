/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { languageRegistryFactory } from '../registry.js';
import type { LanguageHooks, LanguageRegistry, LanguageUnit, RegistrationRefusal } from '../unit.js';
import { stubHooks, validDescriptor, validUnit } from './fixtures.js';

const empty = (): LanguageRegistry => languageRegistryFactory.empty();

function refusalOf(registry: LanguageRegistry, unit: unknown): RegistrationRefusal {
	const outcome = registry.register(unit as LanguageUnit);
	assert.equal(outcome.registered, false);
	return (outcome as { refusal: RegistrationRefusal }).refusal;
}

test('units() returns each unit\'s claim rules exactly as registered, in order', () => {
	const claims = [
		{ fileName: 'pyproject.toml', kind: 'manifest', projectKind: 'second' },
		{ fileName: '*.sample', kind: 'manifest', projectKind: 'plain' },
		{ fileName: 'pyproject.toml', kind: 'manifest', projectKind: 'plain' },
		{ fileName: 'sample.lock', kind: 'lockfile', projectKind: 'plain' },
	] as const;
	const projects = [
		{ projectKind: 'plain', graphSource: 'files', auditable: true, graphTimeoutMs: 1000 },
		{ projectKind: 'second', graphSource: 'files', auditable: true, graphTimeoutMs: 1000 },
	] as const;
	const registry = empty();
	assert.deepEqual(registry.register(validUnit({ claims, projects })), { registered: true, languageId: 'sample' });
	const [stored] = registry.units();
	assert.deepEqual(stored!.descriptor, validDescriptor({ claims, projects }));
	assert.equal(stored!.descriptor.claims.find(rule => rule.fileName === 'pyproject.toml')!.projectKind, 'second');
});

test('a refused unit is not returned by units()', () => {
	const registry = empty();
	const unit = validUnit({ sourceSuffixes: [], resultFormat: 'junit' as never });
	assert.deepEqual(registry.register(unit), {
		registered: false,
		refusal: { languageId: 'sample', missing: ['sourceSuffixes'], inconsistent: ['resultFormat \'junit\' is not \'tap\' or \'exit-code\''] },
	});
	assert.deepEqual(registry.units(), []);
	assert.equal(registry.register(validUnit()).registered, true, 'the refused attempt did not take the id');
});

test('a value that is not a unit is refused without throwing', () => {
	const registry = empty();
	for (const value of [null, undefined, 7, 'unit', []]) assert.deepEqual(refusalOf(registry, value).missing, ['descriptor', 'hooks'], String(value));
	assert.deepEqual(refusalOf(registry, { hooks: {} }).missing, ['descriptor']);
	assert.ok(refusalOf(registry, { descriptor: validDescriptor() }).missing.includes('hooks'));

	const boom = (): never => { throw new Error('boom'); };
	const throwing: readonly unknown[] = [
		Object.defineProperty({ hooks: stubHooks() }, 'descriptor', { get: boom, enumerable: true }),
		{ descriptor: Object.defineProperty({ ...validDescriptor() }, 'claims', { get: boom, enumerable: true }), hooks: stubHooks() },
		{ descriptor: validDescriptor(), hooks: Object.defineProperty({}, 'readGraph', { get: boom }) },
		new Proxy({}, { get: boom }),
	];
	for (const value of throwing) assert.deepEqual(refusalOf(registry, value).inconsistent, ['the unit could not be read: boom']);
	// whatever is thrown, even an error whose own message throws, ends in a refusal
	const unspeakable = Object.defineProperty(new Error(), 'message', { get: boom });
	const hostile = new Proxy({}, { getPrototypeOf: boom });
	for (const thrown of [unspeakable, hostile, Object.defineProperty(new Error(), 'message', { value: Symbol('m') }), null, 'text']) {
		const value = Object.defineProperty({ hooks: stubHooks() }, 'descriptor', { get: () => { throw thrown; }, enumerable: true });
		assert.deepEqual(refusalOf(registry, value), { languageId: '', missing: [], inconsistent: ['the unit could not be read'] });
	}
	// a language id that can be read is still named
	const named = { descriptor: validDescriptor(), hooks: Object.defineProperty({}, 'readGraph', { get: boom }) };
	assert.equal(refusalOf(registry, named).languageId, 'sample');
	const cyclic: Record<string, unknown> = { ...validDescriptor() };
	cyclic['self'] = cyclic;
	assert.match(refusalOf(registry, { descriptor: cyclic, hooks: stubHooks() }).inconsistent[0]!, /could not be read/);
	assert.deepEqual(registry.units(), []);
});

test('two units claiming the same file name both register and both are returned by units()', () => {
	const registry = empty();
	const claims = [{ fileName: 'build.gradle', kind: 'manifest', projectKind: 'plain' }] as const;
	assert.equal(registry.register(validUnit({ languageId: 'java', claims })).registered, true);
	assert.equal(registry.register(validUnit({ languageId: 'kotlin', claims })).registered, true);
	assert.deepEqual(registry.units().map(unit => [unit.descriptor.languageId, unit.descriptor.claims[0]!.fileName]), [['java', 'build.gradle'], ['kotlin', 'build.gradle']]);
});

test('a duplicate language id is refused and the first unit is unchanged', () => {
	const registry = empty();
	registry.register(validUnit());
	const [first] = registry.units();
	assert.deepEqual(refusalOf(registry, validUnit({ sourceSuffixes: ['.other'] })), { languageId: 'sample', missing: [], inconsistent: ['languageId \'sample\' is already registered'] });
	const broken = refusalOf(registry, validUnit({ sourceSuffixes: [] }));
	assert.deepEqual([broken.missing, broken.inconsistent], [['sourceSuffixes'], ['languageId \'sample\' is already registered']]);
	assert.equal(registry.units().length, 1);
	assert.equal(registry.units()[0], first);
	assert.deepEqual(first!.descriptor, validDescriptor());
});

test('the stored unit is a deep-frozen copy with hooks bound at registration', async () => {
	class Hooks {
		private readonly host = 'registry.example';
		async readGraph() { return { established: false, dependencies: [], reason: this.host }; }
	}
	const hooks = new Hooks();
	const descriptor = validDescriptor();
	const unit = { descriptor, hooks: hooks as unknown as LanguageHooks };
	const registry = empty();
	assert.equal(registry.register(unit).registered, true);

	(descriptor.sourceSuffixes as string[]).push('.later');
	(descriptor.claims[0] as { fileName: string }).fileName = 'later.toml';
	(descriptor as { languageId: string }).languageId = 'later';
	hooks.readGraph = async () => ({ established: true, dependencies: [], reason: 'replaced' });
	(hooks as unknown as LanguageHooks & { compareVersions: unknown }).compareVersions = () => 'equal';

	const [stored] = registry.units();
	assert.deepEqual(stored!.descriptor, validDescriptor());
	assert.deepEqual(Object.keys(stored!.hooks), ['readGraph']);
	assert.equal((await stored!.hooks.readGraph!(undefined as never, undefined as never)).reason, 'registry.example');

	const writes: Array<() => void> = [
		() => { (stored as { descriptor: unknown }).descriptor = descriptor; },
		() => { (stored!.hooks as { readGraph: unknown }).readGraph = undefined; },
		() => { (stored!.descriptor as { languageId: string }).languageId = 'x'; },
		() => { (stored!.descriptor.sourceSuffixes as string[]).push('.x'); },
		() => { (stored!.descriptor.claims[0] as { fileName: string }).fileName = 'x'; },
		() => { (stored!.descriptor.projects[0] as { auditable: boolean }).auditable = false; },
		() => { (stored!.descriptor.testCommand as string[]).push('x'); },
	];
	for (const write of writes) assert.throws(write, TypeError, String(write));
	assert.equal(Object.isFrozen(descriptor), false, 'the caller\'s own object is left alone');
});

test('a value of the wrong type is reported without hiding the other problems', () => {
	const wrong: ReadonlyArray<readonly [unknown, string]> = [[1n, '1'], [{ toString: 1 }, 'a value that cannot be written out']];
	for (const [fileName, written] of wrong) {
		const claims = [{ fileName, kind: 'manifest', projectKind: 'plain' }, { fileName: 'sample.toml', kind: 'other', projectKind: 'plain' }];
		const refusal = refusalOf(empty(), { descriptor: { ...validDescriptor(), claims, sourceSuffixes: [] }, hooks: stubHooks() });
		assert.deepEqual(refusal, {
			languageId: 'sample',
			missing: ['sourceSuffixes'],
			inconsistent: [`claim rule ${written} is neither a plain file name nor one leading '*' and a suffix`, 'claim rule \'sample.toml\' has kind \'other\', not \'manifest\' or \'lockfile\''],
		});
	}
});

test('what a descriptor answers from a getter or its prototype is checked and stored', () => {
	const plain = validDescriptor();
	class Claim {
		get fileName() { return 'sample.toml'; }
		get kind() { return 'manifest' as const; }
		get projectKind() { return 'plain'; }
	}
	const project = Object.create(plain.projects[0]!) as object;
	const { languageId, claims: _claims, projects: _projects, ...rest } = plain;
	class Descriptor {
		get languageId() { return languageId; }
		get claims() { return [new Claim()]; }
		get projects() { return [project]; }
	}
	const descriptor = Object.assign(new Descriptor(), rest);
	const registry = empty();
	assert.deepEqual(registry.register({ descriptor: descriptor as never, hooks: stubHooks() }), { registered: true, languageId });
	assert.deepEqual(registry.units()[0]!.descriptor, plain);

	class Wrong { get fileName() { return 'a/b'; } get kind() { return 'manifest'; } get projectKind() { return 'plain'; } }
	const refusal = refusalOf(empty(), { descriptor: { ...plain, claims: [new Wrong()] }, hooks: stubHooks() });
	assert.deepEqual(refusal.inconsistent, ['claim rule \'a/b\' is neither a plain file name nor one leading \'*\' and a suffix']);
});

test('registration fixes which methods are the hooks, not what the object they are bound to holds', () => {
	const given = { ...stubHooks(), answer: 'less' as 'less' | 'greater', compareVersions() { return this.answer; } };
	const registry = empty();
	assert.equal(registry.register(validUnit({ versionScheme: 'custom' }, given)).registered, true);
	const ask = () => registry.units()[0]!.hooks.compareVersions!('1', '2');
	assert.equal(ask(), 'less');
	given.compareVersions = () => 'less';
	given.answer = 'greater';
	// the method registered is still the one called, and it reads the object as it is now
	assert.equal(ask(), 'greater');
});

test('units() is a new list sorted by languageId whatever the registration order', () => {
	const ids = ['rust', 'go', 'c-sharp', 'java'];
	for (const order of [ids, [...ids].reverse()]) {
		const registry = empty();
		for (const languageId of order) registry.register(validUnit({ languageId }));
		const list = registry.units();
		assert.deepEqual(list.map(unit => unit.descriptor.languageId), ['c-sharp', 'go', 'java', 'rust']);
		(list as LanguageUnit[]).length = 0;
		assert.notEqual(registry.units(), list);
		assert.equal(registry.units().length, 4);
	}
});
