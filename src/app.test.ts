// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';

type NotificationPermission = 'default' | 'granted' | 'denied';
const deliveredNotifications: Array<{ title: string; body: string }> = [];

class BrowserNotificationMock {
  static permission: NotificationPermission = 'default';
  static requestPermission = vi.fn(async () => BrowserNotificationMock.permission);

  constructor(title: string, options: { body: string }) {
    deliveredNotifications.push({ title, body: options.body });
  }
}

let intervalIds: number[] = [];
let intervalSpy: ReturnType<typeof vi.spyOn>;

async function clearStoredData(): Promise<void> {
  await db.getNotes();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('daybook-local');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const transaction = request.result.transaction(['notes', 'reminders'], 'readwrite');
      transaction.objectStore('notes').clear();
      transaction.objectStore('reminders').clear();
      transaction.oncomplete = () => { request.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

function buttonContaining(text: string): HTMLButtonElement {
  const button = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent?.includes(text));
  if (!button) throw new Error(`Could not find button containing “${text}”`);
  return button;
}

function setLocalDateTime(selector: string, date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const value = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const input = document.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error(`Could not find ${selector}`);
  input.value = value;
  return value;
}

function submitDialog(): void {
  const form = document.querySelector<HTMLFormElement>('#editor-dialog form');
  if (!form) throw new Error('No editor is open');
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

async function startApp(): Promise<void> {
  vi.resetModules();
  await import('./main');
  await vi.waitFor(() => expect(document.querySelector('#sign-in-form')).not.toBeNull());
}

beforeAll(async () => {
  await db.getNotes();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});

beforeEach(async () => {
  document.body.innerHTML = '<div id="app"></div>';
  Object.defineProperty(window, 'Notification', { configurable: true, value: BrowserNotificationMock });
  BrowserNotificationMock.permission = 'default';
  BrowserNotificationMock.requestPermission = vi.fn(async () => BrowserNotificationMock.permission);
  deliveredNotifications.length = 0;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  intervalIds = [];
  const originalSetInterval = window.setInterval.bind(window);
  intervalSpy = vi.spyOn(window, 'setInterval').mockImplementation(((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = originalSetInterval(handler, timeout, ...args);
    intervalIds.push(id);
    return id;
  }) as typeof window.setInterval);
  await clearStoredData();
  await startApp();
});

afterEach(() => {
  for (const id of intervalIds) window.clearInterval(id);
  intervalSpy.mockRestore();
  vi.restoreAllMocks();
});

afterAll(() => {
  delete (window as Window & { Notification?: unknown }).Notification;
});

describe('authentication and app access', () => {
  it('accepts only the admin/admin credentials', async () => {
    const form = document.querySelector<HTMLFormElement>('#sign-in-form')!;
    (form.querySelector('[name="username"]') as HTMLInputElement).value = 'admin';
    (form.querySelector('[name="password"]') as HTMLInputElement).value = 'admin';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('.page-heading h1')).not.toBeNull());

    document.querySelector('[data-action="sign-out"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('.sign-in-card h1')).not.toBeNull());

    const secondForm = document.querySelector<HTMLFormElement>('#sign-in-form')!;
    (secondForm.querySelector('[name="username"]') as HTMLInputElement).value = 'other';
    (secondForm.querySelector('[name="password"]') as HTMLInputElement).value = 'wrong';
    secondForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.body.textContent).toContain('Invalid username or password'));
    expect(document.querySelector('.page-heading h1')).toBeNull();
  });

  it('does not grant access when Microsoft Entra is not configured', async () => {
    document.querySelector<HTMLButtonElement>('[data-action="entra-sign-in"]')!.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('VITE_ENTRA_CLIENT_ID'));
    expect(document.querySelector('.page-heading h1')).toBeNull();
  });
});

describe('notes and reminders in the app', () => {
  it('supports note and reminder lifecycles, preserves associations on note deletion, and reloads saved data', async () => {
    const form = document.querySelector<HTMLFormElement>('#sign-in-form')!;
    (form.querySelector('[name="username"]') as HTMLInputElement).value = 'admin';
    (form.querySelector('[name="password"]') as HTMLInputElement).value = 'admin';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('.page-heading h1')).not.toBeNull());
    buttonContaining('New note').click();
    (document.querySelector('#note-title') as HTMLInputElement).value = 'Weekend plans';
    (document.querySelector('#note-content') as HTMLTextAreaElement).value = 'Visit the farmers market';
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Weekend plans'));

    buttonContaining('Weekend plans').click();
    expect(document.body.textContent).toContain('Visit the farmers market');
    buttonContaining('Edit note').click();
    (document.querySelector('#note-title') as HTMLInputElement).value = 'Saturday plans';
    (document.querySelector('#note-content') as HTMLTextAreaElement).value = 'Visit the flower market';
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Visit the flower market'));

    buttonContaining('Add reminder').click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Bring a tote bag';
    const linkedDue = setLocalDateTime('#reminder-due', new Date(Date.now() + 3_600_000));
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Bring a tote bag'));
    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    expect(document.body.textContent).toContain('Saturday plans');
    expect(document.body.textContent).toContain(new Intl.DateTimeFormat(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(new Date(linkedDue).getTime()));

    buttonContaining('New reminder').click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Pay parking meter';
    setLocalDateTime('#reminder-due', new Date(Date.now() - 3_600_000));
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Pay parking meter'));
    expect(document.body.textContent).toContain('Standalone');
    expect(document.body.textContent).toContain('Overdue');

    document.querySelector<HTMLButtonElement>('[aria-label="Edit reminder"]')!.click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Renew parking';
    setLocalDateTime('#reminder-due', new Date(Date.now() + 7_200_000));
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Renew parking'));
    expect(document.body.textContent).not.toContain('Pay parking meter');
    const reminderToDelete = [...document.querySelectorAll<HTMLElement>('.reminder-row')]
      .find((row) => row.textContent?.includes('Renew parking'));
    if (!reminderToDelete) throw new Error('Could not find the reminder to delete');
    reminderToDelete.querySelector<HTMLButtonElement>('[aria-label="Delete reminder"]')!.click();
    await vi.waitFor(() => expect(document.body.textContent).not.toContain('Renew parking'));

    document.querySelector<HTMLButtonElement>('[data-view="notes"]')!.click();
    buttonContaining('Saturday plans').click();
    buttonContaining('Add reminder').click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Pack sunscreen';
    setLocalDateTime('#reminder-due', new Date(Date.now() + 86_400_000));
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Pack sunscreen'));

    document.querySelector<HTMLButtonElement>('[aria-label="Delete note"]')!.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Note deleted'));
    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    expect(document.body.textContent).toContain('Bring a tote bag');
    expect(document.body.textContent).toContain('Pack sunscreen');
    expect((document.body.textContent ?? '').match(/Standalone/g)).toHaveLength(2);

    for (const id of intervalIds) window.clearInterval(id);
    intervalIds = [];
    await startApp();
    const reauth = document.querySelector<HTMLFormElement>('#sign-in-form')!;
    (reauth.querySelector('[name="username"]') as HTMLInputElement).value = 'admin';
    (reauth.querySelector('[name="password"]') as HTMLInputElement).value = 'admin';
    reauth.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('.page-heading h1')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    expect(document.body.textContent).toContain('Bring a tote bag');
    expect(document.body.textContent).toContain('Pack sunscreen');
    expect((document.body.textContent ?? '').match(/Standalone/g)).toHaveLength(2);
  });

  it('alerts in the app when due, uses browser notifications when allowed, and keeps the fallback when denied', async () => {
    const form = document.querySelector<HTMLFormElement>('#sign-in-form')!;
    (form.querySelector('[name="username"]') as HTMLInputElement).value = 'admin';
    (form.querySelector('[name="password"]') as HTMLInputElement).value = 'admin';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('.page-heading h1')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    BrowserNotificationMock.requestPermission = vi.fn(async () => {
      BrowserNotificationMock.permission = 'granted';
      return 'granted';
    });
    buttonContaining('Enable notifications').click();
    await vi.waitFor(() => expect(BrowserNotificationMock.requestPermission).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(document.body.textContent).toContain('Browser notifications are enabled'));

    document.querySelector<HTMLButtonElement>('[data-view="reminders"]')!.click();
    buttonContaining('New reminder').click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Take medication';
    setLocalDateTime('#reminder-due', new Date(Date.now() - 60_000));
    submitDialog();
    await vi.waitFor(() => expect(deliveredNotifications).toContainEqual({ title: 'Daybook reminder', body: 'Take medication' }), { timeout: 4_000 });
    expect(document.body.textContent).toContain('Reminder due: Take medication');

    BrowserNotificationMock.permission = 'denied';
    document.querySelector<HTMLButtonElement>('.notification-button')!.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Browser notifications are blocked'));
    buttonContaining('New reminder').click();
    (document.querySelector('#reminder-title') as HTMLInputElement).value = 'Check the oven';
    setLocalDateTime('#reminder-due', new Date(Date.now() - 60_000));
    submitDialog();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Reminder due: Check the oven'), { timeout: 4_000 });
    expect(deliveredNotifications).toHaveLength(1);
  });
});
