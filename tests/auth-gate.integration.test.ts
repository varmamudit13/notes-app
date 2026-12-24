// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function startApp(path = '/'): Promise<void> {
  vi.resetModules();
  window.history.replaceState({}, '', path);
  document.body.innerHTML = '<div id="app"></div>';
  await import('../src/main');
}

function signInForm(): HTMLFormElement {
  const form = document.querySelector<HTMLFormElement>('form');
  if (!form) throw new Error('Sign-in form is not available');
  return form;
}

function submitAdminCredentials(username: string, password: string): void {
  const form = signInForm();
  const usernameInput = form.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
  const passwordInput = form.querySelector<HTMLInputElement>('input[type="password"]');
  if (!usernameInput || !passwordInput) throw new Error('Username and password fields are required');
  usernameInput.value = username;
  passwordInput.value = password;
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

beforeEach(() => {
  vi.spyOn(window, 'setInterval').mockReturnValue(0);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sign-in access gate', () => {
  it.each(['/notes', '/reminders'])('keeps the %s route behind sign-in', async (path) => {
    await startApp(path);

    await vi.waitFor(() => expect(document.body.textContent).toMatch(/sign\s*in/i));
    expect(document.querySelector('.page-heading')).toBeNull();
    expect(document.querySelector('[data-view="notes"]')).toBeNull();
    expect(document.querySelector('[data-view="reminders"]')).toBeNull();
  });

  it('allows admin/admin to use notes and reminders after signing in', async () => {
    await startApp();
    await vi.waitFor(() => expect(document.querySelector('form')).not.toBeNull());
    submitAdminCredentials('admin', 'admin');

    await vi.waitFor(() => expect(document.querySelector('.page-heading h1')?.textContent).toMatch(/notes/i));
    expect(document.querySelector('[data-view="notes"]')).not.toBeNull();
    expect(document.querySelector('[data-view="reminders"]')).not.toBeNull();

    const newNoteButton = [...document.querySelectorAll('button')]
      .find((button) => /new note|create a note/i.test(button.textContent ?? ''));
    expect(newNoteButton).toBeDefined();
    newNoteButton!.click();
    const noteForm = document.querySelector<HTMLFormElement>('#note-form');
    expect(noteForm).not.toBeNull();
    document.querySelector<HTMLInputElement>('#note-title')!.value = 'Protected note';
    document.querySelector<HTMLTextAreaElement>('#note-content')!.value = 'Created after sign-in';
    noteForm!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.body.textContent).toContain('Protected note'));

    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    expect(document.querySelector('.page-heading h1')?.textContent).toMatch(/reminders/i);
  });
});
