import { describe, expect, it } from 'vitest';
import { adminGateAccepts } from '../src/auth/admin-gate';

describe('admin gate logic', () => {
  it('accepts only username=admin and password=admin', () => {
    expect(adminGateAccepts({ username: 'admin', password: 'admin' })).toBe(true);
    expect(adminGateAccepts({ username: 'Admin', password: 'admin' })).toBe(false);
    expect(adminGateAccepts({ username: 'admin', password: 'Admin' })).toBe(false);
    expect(adminGateAccepts({ username: '', password: 'admin' })).toBe(false);
    expect(adminGateAccepts({ username: 'admin', password: '' })).toBe(false);
    expect(adminGateAccepts({ username: 'user', password: 'admin' })).toBe(false);
    expect(adminGateAccepts({ username: 'admin', password: 'password' })).toBe(false);
  });
});
