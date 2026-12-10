import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';

// TASK-ACC-08, DD-01: scrypt$N$r$p$<salt base64url>$<hash base64url>, 16-byte salt, 64-byte key.
const FORMAT = /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$/;

test('should store the hash in the scrypt format of DD-01 without the password (AC-05)', async () => {
  const hash = await hashPassword('pw-valida-1');

  assert.match(hash, FORMAT);
  assert.ok(!hash.includes('pw-valida-1'));
});

test('should use a different salt on every hash of the same password (AC-05)', async () => {
  const [first, second] = await Promise.all([hashPassword('pw-valida-1'), hashPassword('pw-valida-1')]);

  assert.notEqual(first.split('$')[4], second.split('$')[4]);
  assert.notEqual(first, second);
});

test('should accept the right password and refuse a wrong one', async () => {
  const hash = await hashPassword('pw-valida-1');

  assert.equal(await verifyPassword('pw-valida-1', hash), true);
  assert.equal(await verifyPassword('pw-valida-2', hash), false);
});

test('should return false, without throwing, for a malformed stored value', async () => {
  const good = await hashPassword('pw-valida-1');
  const [, n, r, p, salt, key] = good.split('$');
  const malformed = [
    '',
    'scrypt$test',
    `bcrypt$${n}$${r}$${p}$${salt}$${key}`,
    `scrypt$abc$${r}$${p}$${salt}$${key}`,
    `scrypt$${n}$${r}$${p}$${salt}$`,
    `scrypt$${n}$${r}$${p}$${salt}$${key}$extra`,
    `scrypt$1048576$${r}$${p}$${salt}$${key}`, // parameters above the memory limit
  ];

  for (const stored of malformed) assert.equal(await verifyPassword('pw-valida-1', stored), false, stored);
});

test('should provide a dummy hash in the same format that matches no ordinary password (FD-06)', async () => {
  assert.match(DUMMY_HASH, FORMAT);
  assert.equal(await verifyPassword('pw-valida-1', DUMMY_HASH), false);
});
