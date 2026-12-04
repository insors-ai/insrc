/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { languageRegistryFactory, languageRegistryFactoryOver, SHIPPED_LANGUAGE_UNITS } from '../registry.js';
import { validUnit } from './fixtures.js';

test('empty and shipped registries are independent and the shipped list is empty', () => {
	assert.deepEqual(SHIPPED_LANGUAGE_UNITS, []);
	assert.ok(Object.isFrozen(SHIPPED_LANGUAGE_UNITS));
	assert.deepEqual(languageRegistryFactory.shipped().units(), []);

	const factory = languageRegistryFactoryOver([validUnit({ languageId: 'listed' })]);
	const registries = [factory.empty(), factory.empty(), factory.shipped(), factory.shipped(), languageRegistryFactory.shipped()];
	registries[0]!.register(validUnit({ languageId: 'one' }));
	registries[2]!.register(validUnit({ languageId: 'two' }));
	assert.deepEqual(registries.map(registry => registry.units().map(unit => unit.descriptor.languageId)), [['one'], [], ['listed', 'two'], ['listed'], []]);
});

test('a factory over a list holding a refused unit throws naming the unit and its parts', () => {
	const factory = languageRegistryFactoryOver([
		validUnit({ languageId: 'good' }),
		validUnit({ languageId: 'bad', claims: [], resultFormat: 'junit' as never, versionScheme: 'maven' }),
		validUnit({ languageId: 'good' }),
		{ descriptor: validUnit({ languageId: 'unreadable' }).descriptor, hooks: Object.defineProperty({}, 'readGraph', { get: () => { throw new Error('boom'); } }) },
	]);
	assert.throws(() => factory.shipped(), (error: unknown) => {
		assert.ok(error instanceof Error);
		for (const part of [
			'\'bad\'', 'missing: claims', 'resultFormat \'junit\' is not \'tap\' or \'exit-code\'', 'version scheme \'maven\' is not yet provided',
			'\'good\'', 'languageId \'good\' is already registered', '\'unreadable\'', 'the unit could not be read: boom',
		]) assert.ok(error.message.includes(part), `${part} in ${error.message}`);
		return true;
	});
	assert.deepEqual(factory.empty().units(), [], 'an empty registry reads no shipped list');
});
