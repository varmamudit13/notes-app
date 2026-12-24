// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function startApp(path = '/'): Promise<void> {
  vi.resetModules();
  window.history.replaceState({}, '', path);
  document.body.innerHTML = '<div id="app"></div>';
  await import('../src/main');
}

function buttonOrLink(text: RegExp): HTMLButtonElement | HTMLAnchorElement {
  const control = [...document.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>('button, a')]
    .find((candidate) => text.test(candidate.textContent ?? ''));
  if (!control) throw new Error(`Could not find control matching ${text}`);
  return control;
}

beforeEach(() => {
  vi.spyOn(window, 'setInterval').mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sign-in functional behavior', () => {
  it('starts Microsoft-verified sign-in at Microsoft Entra, not a local identity prompt', async () => {
    await startApp();
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/microsoft/i));

    const control = buttonOrLink(/sign\s*in\s+with\s+microsoft/i);
    expect(control).toBeInstanceOf(HTMLAnchorElement);
    const authorizationUrl = new URL((control as HTMLAnchorElement).href);
    expect(authorizationUrl.hostname).toMatch(/(^|\.)login\.microsoftonline\.com$/i);
    expect(authorizationUrl.searchParams.get('client_id')).toBeTruthy();
    expect(authorizationUrl.searchParams.get('redirect_uri')).toBeTruthy();
    expect(authorizationUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizationUrl.searchParams.get('scope')?.toLowerCase()).toContain('openid');
    expect(authorizationUrl.searchParams.get('code_challenge')).toBeTruthy();
    expect(authorizationUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorizationUrl.searchParams.get('state')).toBeTruthy();
    expect(authorizationUrl.searchParams.get('nonce')).toBeTruthy();
  });

  it('does not grant access when Microsoft sign-in is canceled or fails', async () => {
    await startApp('/?error=access_denied&error_description=User%20cancelled');

    await vi.waitFor(() => expect(document.body.textContent).toMatch(/sign\s*in/i));
    expect(document.querySelector('.page-heading')).toBeNull();
    expect(document.querySelector('[data-view="notes"]')).toBeNull();
    expect(document.querySelector('[data-view="reminders"]')).toBeNull();
  });

  it('sign-out clears the session and returns to sign-in', async () => {
    await startApp();
    await vi.waitFor(() => expect(document.querySelector('form')).not.toBeNull());

    const form = document.querySelector<HTMLFormElement>('form')!;
    const username = form.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
    const password = form.querySelector<HTMLInputElement>('input[type="password"]');
    if (!username || !password) throw new Error('Username and password fields are required');
    username.value = 'admin';
    password.value = 'admin';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => expect(document.querySelector('.page-heading')).not.toBeNull());
    buttonOrLink(/sign\s*out/i).click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toMatch(/sign\s*in/i);
      expect(document.querySelector('.page-heading')).toBeNull();
    });
  });

  it('makes clear that the demo sign-in gate does not secure locally stored notes', async () => {
    await startApp();
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/sign\s*in/i));
    expect(document.body.textContent).toMatch(/demo/i);
    expect(document.body.textContent).toMatch(/device|browser|local/i);
    expect(document.body.textContent).toMatch(/not (?:secure|protect)|does not (?:secure|protect)/i);
  });
});
