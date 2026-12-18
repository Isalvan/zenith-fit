import { afterEach, describe, expect, it, vi } from 'vitest';

describe('VITE_ALLOWED_EMAILS', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([undefined, '', '  ', ' , , '])('denies access for %j', async value => {
    vi.stubEnv('VITE_ALLOWED_EMAILS', value);
    const { ALLOWED_EMAILS } = await import('../allowedUsers.js');
    expect(ALLOWED_EMAILS).toEqual([]);
  });

  it('trims and lowercases addresses and ignores empty or duplicate entries', async () => {
    vi.stubEnv('VITE_ALLOWED_EMAILS', ' Alice@Example.com , , bob@example.com,ALICE@example.com,');
    const { ALLOWED_EMAILS } = await import('../allowedUsers.js');
    expect(ALLOWED_EMAILS).toEqual(['alice@example.com', 'bob@example.com']);
  });
});
