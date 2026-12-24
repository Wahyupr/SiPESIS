import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordError, randomPassword } from './password.ts';

test('syarat kata sandi', () => {
  assert.ok(passwordError('123456789'));
  assert.equal(passwordError('1234567890'), null);
  assert.equal(passwordError('a'.repeat(72)), null);
  assert.ok(passwordError('a'.repeat(73)));
  assert.ok(passwordError('é'.repeat(37))); // 37 huruf = 74 byte
});

test('kata sandi sementara sah dan tidak berulang', () => {
  const list = Array.from({ length: 200 }, randomPassword);
  assert.equal(new Set(list).size, 200);
  for (const p of list) { assert.equal(passwordError(p), null); assert.match(p, /^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/); }
});
