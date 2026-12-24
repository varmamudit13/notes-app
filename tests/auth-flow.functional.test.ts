// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

// This spec-driven test file assumes the sign-in feature adds an auth test helper.
// It is expected to fail until the app implements the approved spec.

async function startApp(): Promise<void> {
  vi.resetModules();
  await import('../src/main');
}

describe('auth flow integration contract', () => {
  it('sign-out clears auth state and returns to sign-in screen (test helper)', async () => {
    await startApp();

    // The implementation should expose stable hooks for tests.
    // Examples: window.__authTest.signInAsAdmin(), window.__authTest.signOut(), etc.
    const helper = (window as unknown as { __authTest?: any }).__authTest;
    expect(helper, '__authTest helper').toBeTruthy();

    await helper.signInAsAdmin?.();
    await helper.signOut?.();

    await vi.waitFor(() => {
      const text = document.body.textContent?.toLowerCase() ?? '';
      expect(text).toMatch(/sign\s*in/);
    });
  });
});
