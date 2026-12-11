import { test } from 'node:test';
import assert from 'node:assert/strict';
import { message } from './public/app.js';

test('frontend build message', () => {
  assert.match(message(), /Node.js 24/);
});
