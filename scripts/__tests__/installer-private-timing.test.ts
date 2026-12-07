import { test } from 'node:test';
import { assertPrivateQualificationTiming } from './fixtures/private-qualification-timing.js';

test('private timing admits the successor wrapper after repeated manager inspections', t =>
  assertPrivateQualificationTiming(t, 'source-replay'));
